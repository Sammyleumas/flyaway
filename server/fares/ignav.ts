// Ignav fares client (server-only). Key: IGNAV_API_KEY, sent as X-Api-Key. Host allow-list: ignav.com only.
import type { FareQuery } from '../../shared/fares.ts';

const BASE = 'https://ignav.com/api';

export type FareErrorCode = 'not_configured' | 'unauthorized' | 'billing' | 'bad_request' | 'not_found' | 'unavailable' | 'rate_limited' | 'timeout' | 'upstream_unavailable' | 'upstream_error' | 'invalid_response';
// Explicit fields (no TS parameter properties) so the module also runs under Node's type-stripping loader.
export class FareError extends Error {
  code: FareErrorCode; status?: number; retryAfter?: string; field?: string;
  constructor(code: FareErrorCode, status?: number, retryAfter?: string, field?: string) {
    super(code); this.code = code; this.status = status; this.retryAfter = retryAfter; this.field = field;
  }
}

async function call(path: string, body: unknown, fetchImpl: typeof fetch = fetch): Promise<unknown> {
  const key = process.env.IGNAV_API_KEY;
  if (!key) throw new FareError('not_configured');
  const url = new URL(BASE + path);
  if (url.hostname !== 'ignav.com' || url.protocol !== 'https:') throw new FareError('upstream_error');
  let res: Response;
  try {
    res = await fetchImpl(url.toString(), {
      method: 'POST', headers: { 'X-Api-Key': key, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(Number(process.env.FARES_TIMEOUT_MS ?? 25_000)),
    });
  } catch (e) {
    const t = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError');
    throw new FareError(t ? 'timeout' : 'upstream_unavailable');
  }
  const json = await res.json().catch(() => null);
  if (res.ok) { if (json === null) throw new FareError('invalid_response'); return json; }
  const field = typeof (json as { error?: { field?: unknown } })?.error?.field === 'string' ? (json as { error: { field: string } }).error.field : undefined;
  const map: Record<number, FareError['code']> = { 400: 'bad_request', 401: 'unauthorized', 402: 'billing', 403: 'unauthorized', 404: 'not_found', 424: 'unavailable', 429: 'rate_limited' };
  throw new FareError(map[res.status] ?? 'upstream_error', res.status, res.headers.get('Retry-After') ?? undefined, field);
}

export function fareRequestBody(q: FareQuery) {
  return {
    origin: q.origin, destination: q.destination, departure_date: q.departureDate,
    ...(q.returnDate ? { return_date: q.returnDate } : {}),
    adults: q.adults,
    ...(q.children ? { children: q.children } : {}),
    ...(q.infantsInSeat ? { infants_in_seat: q.infantsInSeat } : {}),
    ...(q.infantsOnLap ? { infants_on_lap: q.infantsOnLap } : {}),
    cabin_class: q.cabinClass,
    ...(q.maxStops !== undefined ? { max_stops: q.maxStops } : {}),
    ...(q.market ? { market: q.market } : {}),
  };
}

async function getJson(path: string, params: URLSearchParams, fetchImpl: typeof fetch = fetch): Promise<unknown> {
  const key = process.env.IGNAV_API_KEY;
  if (!key) throw new FareError('not_configured');
  let res: Response;
  try {
    res = await fetchImpl(`${BASE}${path}?${params}`, { headers: { 'X-Api-Key': key, Accept: 'application/json' }, signal: AbortSignal.timeout(Number(process.env.FARES_TIMEOUT_MS ?? 25_000)) });
  } catch (e) {
    const t = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError');
    throw new FareError(t ? 'timeout' : 'upstream_unavailable');
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new FareError(({ 400: 'bad_request', 401: 'unauthorized', 402: 'billing', 403: 'unauthorized', 429: 'rate_limited' } as Record<number, FareError['code']>)[res.status] ?? 'upstream_error', res.status);
  if (json === null) throw new FareError('invalid_response');
  return json;
}

export const ignav = {
  /** GET /api/airports?q=&limit= → [{code, name, city, country}] */
  airports: (q: string, limit: number, f?: typeof fetch) => getJson('/airports', new URLSearchParams({ q, limit: String(limit) }), f),
  searchFares: (q: FareQuery, f?: typeof fetch) => call(q.returnDate ? '/fares/round-trip' : '/fares/one-way', fareRequestBody(q), f),
  bookingLinks: (id: string, f?: typeof fetch) => call('/fares/booking-links', { ignav_id: id }, f),
};
