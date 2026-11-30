// Request handlers, kept separate from api/ so they can be unit-tested with plain Request objects.
import {
  buildSearchParams, isSafeOagCursor, isValidDate, normalizeFlight, normalizePage, OAG_BASE, validateSearch,
  type ApiError, type Flight, type FlightPage, type SearchInput,
} from '../shared/flight.ts';
import { cacheGet, cacheSet, cacheTtlMs, dedupe, statusCacheTtlMs } from './cache.ts';
import { mapStatus, type FlightStatus } from '../shared/status.ts';
import { fail, json, logUsage, mapUpstreamError, oagGet } from './oag.ts';
import { clientIp, rateLimit } from './rateLimit.ts';

const up = (v: string | null) => v?.trim().toUpperCase() || undefined;
const okHeaders = (cache: 'HIT' | 'MISS', ttlMs = cacheTtlMs()) => ({
  // Browser: no caching. CDN: share identical requests for the configured TTL.
  'Cache-Control': ttlMs > 0 ? `public, max-age=0, s-maxage=${Math.round(ttlMs / 1000)}` : 'no-store',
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
async function fetchOag<T>(
  url: string, parse: (body: unknown) => T, fetchImpl?: typeof fetch,
  opts: { cacheKey?: string; ttlMs?: number } = {},
): Promise<Outcome<T> & { cache: 'HIT' | 'MISS' }> {
  const key = opts.cacheKey ?? url;
  const cached = cacheGet<T>(key);
  if (cached) return { ok: true, value: cached, status: 200, ms: 0, cache: 'HIT' };
  const outcome = await dedupe<Outcome<T>>(key, async () => {
    const r = await oagGet(url, fetchImpl);
    if ('code' in r) return { ok: false, err: r, status: r.code === 'not_configured' ? 503 : r.code === 'timeout' ? 504 : 502 };
    if (!r.ok) {
      const m = mapUpstreamError(r);
      return { ok: false, err: m.err, status: m.status, upstream: r.status, ms: r.latencyMs, retryAfter: r.retryAfter };
    }
    try {
      const value = parse(r.body);
      cacheSet(key, value, Date.now(), opts.ttlMs ?? cacheTtlMs());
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

// Flight identifier rules: OAG schedule instance keys are opaque tokens; allow only URL-safe characters.
export const KEY_RE = /^[A-Za-z0-9._~-]{1,200}$/;

export interface FlightDetailPayload {
  flight: Flight;
  status: FlightStatus;
  source: 'oag';
  /** When FLYAWAY retrieved this from OAG (not when OAG last updated the flight). */
  fetchedAt: string;
}

function parseDetail(b: unknown): FlightDetailPayload {
  // The single-instance endpoint may return an envelope with data[] or a bare record.
  let flight: Flight | null = null;
  try { flight = normalizePage(b).flights[0] ?? null; } catch { flight = normalizeFlight(b); }
  if (!flight) throw new Error('no flight');
  return { flight, status: mapStatus(flight.status, { provider: 'OAG', updatedAt: flight.lastUpdated ?? null }), source: 'oag', fetchedAt: new Date().toISOString() };
}

/**
 * Single-flight lookup → OAG GET /flight-instances/{DepartureDate}/{ScheduleInstanceKey}?version=v2
 * mode 'details': normal cache TTL. mode 'status': short TTL so manual refreshes see recent data
 * while still collapsing rapid repeat clicks across users into one upstream call.
 */
async function lookup(req: Request, mode: 'details' | 'status', fetchImpl?: typeof fetch): Promise<Response> {
  const blocked = guard(req); if (blocked) return blocked;
  const q = new URL(req.url).searchParams;
  const date = q.get('date') ?? '', key = q.get('key') ?? '';
  if (!date) return fail({ error: 'Departure date is required', code: 'bad_request' }, 400);
  if (!isValidDate(date)) return fail({ error: 'Invalid departure date (expected YYYY-MM-DD)', code: 'bad_request' }, 400);
  if (!key) return fail({ error: 'Schedule instance key is required', code: 'bad_request' }, 400);
  if (!KEY_RE.test(key)) return fail({ error: 'Invalid schedule instance key', code: 'bad_request' }, 400);

  const url = `${OAG_BASE}${date}/${encodeURIComponent(key)}?${new URLSearchParams({ Content: 'Status', CodeType: 'IATA', version: 'v2' })}`;
  const ttlMs = mode === 'status' ? statusCacheTtlMs() : cacheTtlMs();
  const o = await fetchOag<FlightDetailPayload>(url, parseDetail, fetchImpl, { cacheKey: `${mode}:${url}`, ttlMs });
  logUsage({ endpoint: 'flight-instances/{date}/{key}', mode, cache: o.cache, ...(o.ok ? { status: o.status, ms: o.ms } : { status: o.upstream, error: o.err.code }) });
  if (!o.ok) {
    const err = o.err.code === 'not_found' ? { ...o.err, error: 'This flight could not be found.' } : o.err;
    return fail(err, o.status, o.retryAfter ? { 'Retry-After': o.retryAfter } : {});
  }
  return json(o.value, 200, okHeaders(o.cache, ttlMs));
}

/** GET /api/flights/details?date=YYYY-MM-DD&key=<ScheduleInstanceKey> (also served at legacy /api/flight) */
export const detailHandler = (req: Request, fetchImpl?: typeof fetch) => lookup(req, 'details', fetchImpl);
/** GET /api/flights/status?date=YYYY-MM-DD&key=<ScheduleInstanceKey> — used by manual refresh. */
export const statusHandler = (req: Request, fetchImpl?: typeof fetch) => lookup(req, 'status', fetchImpl);
