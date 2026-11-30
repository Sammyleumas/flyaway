import { normalizeBookingLinks, normalizeFares, parseFareQuery } from '../../shared/fares.ts';
import { cacheGet, cacheSet, dedupe } from '../cache.ts';
import { fail, json } from '../oag.ts';
import { clientIp, rateLimit } from '../rateLimit.ts';
import { FareError, ignav } from './ignav.ts';

// Prices move quickly: short cache (FARES_CACHE_SECONDS, default 120, max 600). Each Ignav call is billed.
const ttl = () => Math.min(Math.max(Number(process.env.FARES_CACHE_SECONDS ?? 120), 0), 600) * 1000;
const ID_RE = /^[A-Za-z0-9_-]{8,128}$/;

const COPY: Record<FareError['code'], [string, number]> = {
  not_configured: ['Fare search is not configured (IGNAV_API_KEY).', 503],
  unauthorized: ['Fare service authentication failed.', 502],
  billing: ['Fare service account requires billing attention.', 502],
  bad_request: ['The fare service rejected the search parameters.', 400],
  not_found: ['This fare is no longer available. Please search again.', 404],
  unavailable: ['Fares could not be retrieved for this search. Try again or adjust the dates.', 502],
  rate_limited: ['Fare search is temporarily limited. Please try again shortly.', 429],
  timeout: ["The fare service didn't respond in time.", 504],
  upstream_unavailable: ["We couldn't connect to the fare service.", 502],
  upstream_error: ['The fare service returned an error.', 502],
  invalid_response: ['The fare service returned an unexpected response.', 502],
};
const CODE: Record<FareError['code'], string> = { not_configured: 'not_configured', unauthorized: 'unauthorized', billing: 'unauthorized', bad_request: 'bad_request',
  not_found: 'not_found', unavailable: 'upstream_error', rate_limited: 'rate_limited', timeout: 'timeout', upstream_unavailable: 'upstream_unavailable', upstream_error: 'upstream_error', invalid_response: 'invalid_response' };

function err(e: unknown, endpoint: string) {
  const fe = e instanceof FareError ? e : new FareError('invalid_response');
  console.log(JSON.stringify({ evt: 'fares_call', endpoint, error: fe.code, status: fe.status }));
  const [msg, status] = COPY[fe.code];
  return fail({ error: fe.field && fe.code === 'bad_request' ? `${msg} (${fe.field})` : msg, code: CODE[fe.code] as never }, status, fe.retryAfter ? { 'Retry-After': fe.retryAfter } : {});
}
function guard(req: Request) {
  if (req.method !== 'GET') return fail({ error: 'Use GET', code: 'bad_request' }, 405);
  const rl = rateLimit(`fares:${clientIp(req)}`, Number(process.env.FARES_RATE_LIMIT_PER_MINUTE ?? 10));
  return rl.ok ? null : fail({ error: 'Fare search is temporarily limited. Please try again shortly.', code: 'rate_limited' }, 429, { 'Retry-After': String(rl.retryAfter) });
}

/** GET /api/fares/search?origin=LOS&destination=LHR&date=2026-12-14[&return=][&adults=1][&cabin=economy][&maxStops=][&market=] */
export async function fareSearchHandler(req: Request, fetchImpl?: typeof fetch, mode: 'any' | 'one-way' | 'round-trip' = 'any'): Promise<Response> {
  const g = guard(req); if (g) return g;
  const q = parseFareQuery(new URL(req.url).searchParams);
  if (typeof q === 'string') return fail({ error: q, code: 'bad_request' }, 400);
  if (mode === 'one-way' && q.returnDate) return fail({ error: 'return is not allowed for one-way searches', code: 'bad_request' }, 400);
  if (mode === 'round-trip' && !q.returnDate) return fail({ error: 'return date is required for round-trip searches', code: 'bad_request' }, 400);
  const key = `fares:${JSON.stringify(q)}`;
  const hit = cacheGet<ReturnType<typeof normalizeFares>>(key);
  if (hit) return json(hit, 200, { 'Cache-Control': 'private, no-store', 'X-Flyaway-Cache': 'HIT' });
  try {
    const value = await dedupe(key, async () => {
      const body = await ignav.searchFares(q, fetchImpl);
      try { return normalizeFares(body, q); } catch { throw new FareError('invalid_response'); }
    });
    cacheSet(key, value, Date.now(), ttl());
    console.log(JSON.stringify({ evt: 'fares_call', endpoint: 'search', origin: q.origin, destination: q.destination, offers: value.offers.length }));
    return json(value, 200, { 'Cache-Control': 'private, no-store', 'X-Flyaway-Cache': 'MISS' });
  } catch (e) { return err(e, 'search'); }
}

/** GET /api/fares/booking-links?id=<ignav_id> */
export async function bookingLinksHandler(req: Request, fetchImpl?: typeof fetch): Promise<Response> {
  const g = guard(req); if (g) return g;
  const id = new URL(req.url).searchParams.get('id') ?? '';
  if (!ID_RE.test(id)) return fail({ error: 'Invalid fare id', code: 'bad_request' }, 400);
  try {
    const body = await ignav.bookingLinks(id, fetchImpl);
    try { return json(normalizeBookingLinks(body, id), 200, { 'Cache-Control': 'private, no-store' }); }
    catch { throw new FareError('invalid_response'); }
  } catch (e) { return err(e, 'booking-links'); }
}

/** GET /api/fares/one-way — Ignav POST /api/fares/one-way */
export const oneWayHandler = (req: Request, f?: typeof fetch) => fareSearchHandler(req, f, 'one-way');
/** GET /api/fares/round-trip — Ignav POST /api/fares/round-trip */
export const roundTripHandler = (req: Request, f?: typeof fetch) => fareSearchHandler(req, f, 'round-trip');
/**
 * GET /api/fares/price-details?id=<ignav_id> — Ignav POST /api/fares/booking-links.
 * Re-confirms the itinerary with the provider and returns its booking options. Unknown/expired ids → 404.
 */
export const priceDetailsHandler = bookingLinksHandler;

/** GET /api/airports?q=lag — Ignav GET /api/airports (airport-level IATA codes only). Cached 24 h. */
export async function airportsHandler(req: Request, fetchImpl?: typeof fetch): Promise<Response> {
  const g = guard(req); if (g) return g;
  const q = (new URL(req.url).searchParams.get('q') ?? '').trim();
  if (q.length < 2 || q.length > 40 || /[^\p{L}\p{N} .,'()-]/u.test(q)) return fail({ error: 'q must be 2–40 letters', code: 'bad_request' }, 400);
  const key = `airports:${q.toLowerCase()}`;
  const hit = cacheGet<unknown>(key);
  if (hit) return json(hit, 200, { 'Cache-Control': 'public, max-age=3600, s-maxage=86400' });
  try {
    const body = await dedupe(key, () => ignav.airports(q, 8, fetchImpl));
    const list = Array.isArray(body) ? body : Array.isArray((body as { airports?: unknown })?.airports) ? (body as { airports: unknown[] }).airports : null;
    if (!list) throw new FareError('invalid_response');
    const airports = list.flatMap((a) => {
      const r = a as Record<string, unknown>;
      const code = typeof r.code === 'string' ? r.code.toUpperCase() : '';
      return /^[A-Z]{3}$/.test(code) ? [{ code, name: typeof r.name === 'string' ? r.name : null, city: typeof r.city === 'string' ? r.city : null, country: typeof r.country === 'string' ? r.country : null }] : [];
    });
    const out = { airports, source: 'Ignav' };
    cacheSet(key, out, Date.now(), 86_400_000);
    return json(out, 200, { 'Cache-Control': 'public, max-age=3600, s-maxage=86400' });
  } catch (e) { return err(e, 'airports'); }
}
