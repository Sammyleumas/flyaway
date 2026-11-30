// Request handlers, kept separate from api/ so they can be unit-tested with plain Request objects.
import { buildSearchParams, isSafeOagCursor, isValidDate, normalizeFlight, normalizePage, OAG_BASE, validateSearch, type SearchInput } from '../shared/flight.ts';
import { fail, json, logUsage, mapUpstreamError, oagGet } from './oag.ts';
import { clientIp, rateLimit } from './rateLimit.ts';

const CACHE_OK = { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120' };
const up = (v: string | null) => v?.trim().toUpperCase() || undefined;

function guard(req: Request): Response | null {
  if (req.method !== 'GET') return fail({ error: 'Use GET', code: 'bad_request' }, 405, { Allow: 'GET' });
  const rl = rateLimit(clientIp(req));
  if (!rl.ok) return fail({ error: 'Too many requests — please wait a moment', code: 'rate_limited' }, 429, { 'Retry-After': String(rl.retryAfter) });
  return null;
}

/** GET /api/flights?from=LOS&to=LHR&date=2026-11-30[&carrier=BA&flightNumber=74][&limit=25] | ?cursor=<paging.next URL> */
export async function searchHandler(req: Request, fetchImpl?: typeof fetch): Promise<Response> {
  const blocked = guard(req); if (blocked) return blocked;
  const q = new URL(req.url).searchParams;
  const cursor = q.get('cursor');
  const input: SearchInput = {
    from: up(q.get('from')), to: up(q.get('to')), date: q.get('date')?.trim(),
    carrier: up(q.get('carrier')), flightNumber: up(q.get('flightNumber')),
    limit: q.get('limit') ? Number(q.get('limit')) : undefined,
  };

  let url: string;
  if (cursor) {
    if (!isSafeOagCursor(cursor)) return fail({ error: 'Invalid cursor', code: 'bad_request' }, 400);
    url = cursor;
  } else {
    const invalid = validateSearch(input);
    if (invalid) return fail({ error: invalid, code: 'bad_request' }, 400);
    url = `${OAG_BASE}?${buildSearchParams(input)}`;
  }

  const r = await oagGet(url, fetchImpl);
  const meta = { endpoint: 'flight-instances', page: cursor ? 'cursor' : 'first', from: input.from, to: input.to, date: input.date, carrier: input.carrier, flightNumber: input.flightNumber };
  if ('code' in r) { logUsage({ ...meta, error: r.code }); return fail(r, r.code === 'not_configured' ? 503 : 502); }
  if (!r.ok) {
    const { err, status } = mapUpstreamError(r);
    logUsage({ ...meta, status: r.status, ms: r.latencyMs, error: err.code });
    return fail(err, status, r.retryAfter ? { 'Retry-After': r.retryAfter } : {});
  }
  try {
    const page = normalizePage(r.body);
    logUsage({ ...meta, status: r.status, ms: r.latencyMs, results: page.count });
    return json(page, 200, CACHE_OK);
  } catch (e) {
    logUsage({ ...meta, status: r.status, ms: r.latencyMs, error: 'invalid_response' });
    return fail({ error: 'OAG returned an unexpected response shape', code: 'invalid_response', detail: String(e) }, 502);
  }
}

const KEY_RE = /^[A-Za-z0-9._~-]{1,200}$/;

/** GET /api/flight?date=YYYY-MM-DD&key=<ScheduleInstanceKey> → OAG /flight-instances/{date}/{key} */
export async function detailHandler(req: Request, fetchImpl?: typeof fetch): Promise<Response> {
  const blocked = guard(req); if (blocked) return blocked;
  const q = new URL(req.url).searchParams;
  const date = q.get('date') ?? '', key = q.get('key') ?? '';
  if (!isValidDate(date)) return fail({ error: 'date must be YYYY-MM-DD', code: 'bad_request' }, 400);
  if (!KEY_RE.test(key)) return fail({ error: 'Invalid schedule instance key', code: 'bad_request' }, 400);

  const url = `${OAG_BASE}${date}/${encodeURIComponent(key)}?${new URLSearchParams({ Content: 'Status', CodeType: 'IATA', version: 'v2' })}`;
  const r = await oagGet(url, fetchImpl);
  if ('code' in r) { logUsage({ endpoint: 'flight-instances/{date}/{key}', error: r.code }); return fail(r, r.code === 'not_configured' ? 503 : 502); }
  if (!r.ok) {
    const { err, status } = mapUpstreamError(r);
    logUsage({ endpoint: 'flight-instances/{date}/{key}', status: r.status, ms: r.latencyMs, error: err.code });
    return fail(err, status);
  }
  logUsage({ endpoint: 'flight-instances/{date}/{key}', status: r.status, ms: r.latencyMs });
  let flight = null;
  try { flight = normalizePage(r.body).flights[0] ?? null; } catch { flight = normalizeFlight(r.body); }
  if (!flight) return fail({ error: 'OAG returned an unexpected response shape', code: 'invalid_response' }, 502);
  return json({ flight, source: 'oag', fetchedAt: new Date().toISOString() }, 200, CACHE_OK);
}
