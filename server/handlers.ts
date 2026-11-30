// Request handlers, kept separate from api/ so they can be unit-tested with plain Request objects.
import {
  buildSearchParams, isSafeOagCursor, isValidDate, normalizeFlight, normalizePage, OAG_BASE, validateSearch,
  type ApiError, type Flight, type FlightPage, type SearchInput,
} from '../shared/flight.ts';
import { cacheGet, cacheSet, cacheTtlMs, dedupe } from './cache.ts';
import { fail, json, logUsage, mapUpstreamError, oagGet } from './oag.ts';
import { clientIp, rateLimit } from './rateLimit.ts';

const up = (v: string | null) => v?.trim().toUpperCase() || undefined;
const okHeaders = (cache: 'HIT' | 'MISS') => ({
  // Browser: no caching. CDN: share identical searches for the configured TTL.
  'Cache-Control': cacheTtlMs() > 0 ? `public, max-age=0, s-maxage=${cacheTtlMs() / 1000}` : 'no-store',
  'X-Flyaway-Cache': cache,
});

function guard(req: Request): Response | null {
  if (req.method !== 'GET') return fail({ error: 'Use GET', code: 'bad_request' }, 405, { Allow: 'GET' });
  const rl = rateLimit(clientIp(req));
  if (!rl.ok) return fail({ error: 'Flight search is temporarily limited. Please try again shortly.', code: 'rate_limited' }, 429, { 'Retry-After': String(rl.retryAfter) });
  return null;
}

type Outcome<T> =
  | { ok: true; value: T; status: number; ms: number }
  | { ok: false; err: ApiError; status: number; upstream?: number; ms?: number; retryAfter?: string };

/** Shared fetch → map errors → normalise pipeline, with caching + in-flight de-duplication by URL. */
async function fetchOag<T>(url: string, parse: (body: unknown) => T, fetchImpl?: typeof fetch): Promise<Outcome<T> & { cache: 'HIT' | 'MISS' }> {
  const cached = cacheGet<T>(url);
  if (cached) return { ok: true, value: cached, status: 200, ms: 0, cache: 'HIT' };
  const outcome = await dedupe<Outcome<T>>(url, async () => {
    const r = await oagGet(url, fetchImpl);
    if ('code' in r) return { ok: false, err: r, status: r.code === 'not_configured' ? 503 : r.code === 'timeout' ? 504 : 502 };
    if (!r.ok) {
      const m = mapUpstreamError(r);
      return { ok: false, err: m.err, status: m.status, upstream: r.status, ms: r.latencyMs, retryAfter: r.retryAfter };
    }
    try {
      const value = parse(r.body);
      cacheSet(url, value);
      return { ok: true, value, status: r.status, ms: r.latencyMs };
    } catch {
      return { ok: false, err: { error: 'The flight data service returned an unexpected response.', code: 'invalid_response' }, status: 502, upstream: r.status, ms: r.latencyMs };
    }
  });
  return { ...outcome, cache: 'MISS' };
}

/**
 * GET /api/flights/search?origin=LOS&destination=LHR&date=2026-11-30[&limit=25]
 *     /api/flights/search?carrier=BA&flightNumber=74&date=2026-11-30
 *     /api/flights/search?cursor=<paging.next URL from a previous response>
 * (`from` / `to` are accepted as aliases of origin / destination.)
 */
export async function searchHandler(req: Request, fetchImpl?: typeof fetch): Promise<Response> {
  const blocked = guard(req); if (blocked) return blocked;
  const q = new URL(req.url).searchParams;
  const cursor = q.get('cursor');
  const input: SearchInput = {
    from: up(q.get('origin') ?? q.get('from')), to: up(q.get('destination') ?? q.get('to')), date: q.get('date')?.trim(),
    carrier: up(q.get('carrier')), flightNumber: up(q.get('flightNumber')),
    limit: q.get('limit') ? Number(q.get('limit')) : undefined,
  };

  let url: string;
  if (cursor) {
    // Pagination URLs come back from the browser, so they are untrusted: only official OAG hosts/paths.
    if (!isSafeOagCursor(cursor)) return fail({ error: 'Invalid pagination cursor', code: 'bad_request' }, 400);
    url = cursor;
  } else {
    const invalid = validateSearch(input);
    if (invalid) return fail({ error: invalid, code: 'bad_request' }, 400);
    url = `${OAG_BASE}?${buildSearchParams(input)}`;
  }

  const o = await fetchOag<FlightPage>(url, (b) => normalizePage(b), fetchImpl);
  logUsage({
    endpoint: 'flight-instances', page: cursor ? 'cursor' : 'first', origin: input.from, destination: input.to, date: input.date,
    carrier: input.carrier, flightNumber: input.flightNumber, cache: o.cache,
    ...(o.ok ? { status: o.status, ms: o.ms, results: o.value.count } : { status: o.upstream, ms: o.ms, error: o.err.code }),
  });
  if (!o.ok) return fail(o.err, o.status, o.retryAfter ? { 'Retry-After': o.retryAfter } : {});
  return json(o.value, 200, okHeaders(o.cache));
}

const KEY_RE = /^[A-Za-z0-9._~-]{1,200}$/;

/** GET /api/flight?date=YYYY-MM-DD&key=<ScheduleInstanceKey> → OAG /flight-instances/{DepartureDate}/{ScheduleInstanceKey} */
export async function detailHandler(req: Request, fetchImpl?: typeof fetch): Promise<Response> {
  const blocked = guard(req); if (blocked) return blocked;
  const q = new URL(req.url).searchParams;
  const date = q.get('date') ?? '', key = q.get('key') ?? '';
  if (!isValidDate(date)) return fail({ error: 'date must be YYYY-MM-DD', code: 'bad_request' }, 400);
  if (!KEY_RE.test(key)) return fail({ error: 'Invalid schedule instance key', code: 'bad_request' }, 400);

  const url = `${OAG_BASE}${date}/${encodeURIComponent(key)}?${new URLSearchParams({ Content: 'Status', CodeType: 'IATA', version: 'v2' })}`;
  const o = await fetchOag<{ flight: Flight; source: 'oag'; fetchedAt: string }>(url, (b) => {
    // The single-instance endpoint may return an envelope with data[] or a bare record.
    let flight: Flight | null = null;
    try { flight = normalizePage(b).flights[0] ?? null; } catch { flight = normalizeFlight(b); }
    if (!flight) throw new Error('no flight');
    return { flight, source: 'oag', fetchedAt: new Date().toISOString() };
  }, fetchImpl);
  logUsage({ endpoint: 'flight-instances/{date}/{key}', cache: o.cache, ...(o.ok ? { status: o.status, ms: o.ms } : { status: o.upstream, error: o.err.code }) });
  if (!o.ok) return fail(o.err, o.status, o.retryAfter ? { 'Retry-After': o.retryAfter } : {});
  return json(o.value, 200, okHeaders(o.cache));
}
