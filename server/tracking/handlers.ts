// FLYAWAY tracking API handlers (provider-agnostic). Routes live in api/tracking/*.
import { findAirline, AIRLINES } from '../../src/data/airlines.ts';
import {
  ICAO24_RE, parseBBox, parseFlightQuery, snapBBox,
  type AircraftListResponse, type FlightTrackResponse, type TrackResponse,
} from '../../shared/tracking.ts';
import { cacheGet, cacheSet, dedupe } from '../cache.ts';
import { fail, json } from '../oag.ts';
import { clientIp, rateLimit } from '../rateLimit.ts';
import { demoProvider } from './demo.ts';
import { openSky } from './opensky.ts';
import { ProviderError, type TrackingProvider } from './types.ts';

const MAX_AIRCRAFT = 3000;

/** Real data in production, always: demo mode is refused on Vercel production deployments. */
export function activeProvider(): TrackingProvider {
  const wantsDemo = process.env.TRACKING_PROVIDER === 'demo';
  if (wantsDemo && process.env.VERCEL_ENV === 'production') {
    console.warn(JSON.stringify({ evt: 'tracking_demo_refused', reason: 'TRACKING_PROVIDER=demo is ignored in production' }));
    return openSky;
  }
  return wantsDemo ? demoProvider : openSky;
}
/** Positions are cached briefly; OpenSky anonymous resolution is ~10 s, so shorter adds cost without new data. */
const ttlMs = () => Math.min(Math.max(Number(process.env.TRACKING_CACHE_SECONDS ?? 10), 0), 60) * 1000;

const MESSAGES: Record<ProviderError['code'], [string, number]> = {
  unauthorized: ['Aircraft tracking service authentication failed.', 502],
  rate_limited: ['Aircraft tracking is temporarily limited. Please try again shortly.', 429],
  timeout: ["The aircraft tracking service didn't respond in time.", 504],
  upstream_unavailable: ["We couldn't connect to the aircraft tracking service.", 502],
  upstream_error: ['The aircraft tracking service returned an error.', 502],
  invalid_response: ['The aircraft tracking service returned an unexpected response.', 502],
  not_found: ['No position data is available for this aircraft.', 404],
  not_configured: ['Aircraft tracking is not configured.', 503],
};

function guard(req: Request): Response | null {
  if (req.method !== 'GET') return fail({ error: 'Use GET', code: 'bad_request' }, 405, { Allow: 'GET' });
  const rl = rateLimit(`trk:${clientIp(req)}`, Number(process.env.TRACKING_RATE_LIMIT_PER_MINUTE ?? 30));
  if (!rl.ok) return fail({ error: 'Aircraft tracking is temporarily limited. Please try again shortly.', code: 'rate_limited' }, 429, { 'Retry-After': String(rl.retryAfter) });
  return null;
}

async function cached<T>(key: string, run: () => Promise<T>): Promise<{ value: T; hit: boolean }> {
  const hit = cacheGet<T>(key);
  if (hit) return { value: hit, hit: true };
  const value = await dedupe(key, run);
  cacheSet(key, value, Date.now(), ttlMs());
  return { value, hit: false };
}

function providerFail(e: unknown, endpoint: string): Response {
  const err = e instanceof ProviderError ? e : new ProviderError('upstream_error');
  console.log(JSON.stringify({ evt: 'tracking_call', endpoint, error: err.code, status: err.upstreamStatus }));
  const [msg, status] = MESSAGES[err.code];
  return fail({ error: msg, code: err.code === 'not_found' ? 'not_found' : err.code }, status, err.retryAfter ? { 'Retry-After': err.retryAfter } : {});
}

const headers = (hit: boolean) => ({ 'Cache-Control': `public, max-age=0, s-maxage=${Math.round(ttlMs() / 1000)}`, 'X-Flyaway-Cache': hit ? 'HIT' : 'MISS' });

/** GET /api/tracking/aircraft?lamin&lomin&lamax&lomax  (omit all four for global) */
export async function aircraftHandler(req: Request, fetchImpl?: typeof fetch): Promise<Response> {
  const blocked = guard(req); if (blocked) return blocked;
  const q = new URL(req.url).searchParams;
  const hex = q.get('icao24');
  if (hex !== null) return aircraftByIdHandler(req, fetchImpl, hex);
  const b = parseBBox(q);
  if (typeof b === 'string') return fail({ error: b, code: 'bad_request' }, 400);
  const p = activeProvider();
  const snapped = snapBBox(b);
  try {
    const { value, hit } = await cached(`trk:bbox:${p.info.name}:${Object.values(snapped).join(',')}`, () => p.inBounds(snapped, fetchImpl));
    const inView = value.aircraft.filter((a) => a.latitude >= b.lamin && a.latitude <= b.lamax && a.longitude >= b.lomin && a.longitude <= b.lomax);
    const body: AircraftListResponse = {
      aircraft: inView.slice(0, MAX_AIRCRAFT), provider: p.info, providerTime: value.providerTime,
      fetchedAt: new Date().toISOString(), truncated: inView.length > MAX_AIRCRAFT, discarded: value.discarded,
    };
    return json(body, 200, headers(hit));
  } catch (e) { return providerFail(e, 'aircraft'); }
}

/** GET /api/tracking/aircraft/:icao24 (or ?icao24=) */
export async function aircraftByIdHandler(req: Request, fetchImpl?: typeof fetch, hexParam?: string): Promise<Response> {
  if (hexParam === undefined) { const blocked = guard(req); if (blocked) return blocked; }
  const hex = (hexParam ?? new URL(req.url).pathname.split('/').pop() ?? '').trim().toLowerCase();
  if (!ICAO24_RE.test(hex)) return fail({ error: 'icao24 must be a 6-character hexadecimal address', code: 'bad_request' }, 400);
  const p = activeProvider();
  try {
    const { value, hit } = await cached(`trk:hex:${p.info.name}:${hex}`, () => p.byIcao24([hex], fetchImpl));
    const a = value.aircraft[0];
    if (!a) return fail({ error: 'This aircraft is not currently reporting a position.', code: 'not_found' }, 404);
    return json({ aircraft: a, provider: p.info, providerTime: value.providerTime, fetchedAt: new Date().toISOString() }, 200, headers(hit));
  } catch (e) { return providerFail(e, 'aircraft/:icao24'); }
}

/** GET /api/tracking/flight?flight=BA75 — resolves a flight number to candidate callsigns, then to broadcasting aircraft. */
export async function flightHandler(req: Request, fetchImpl?: typeof fetch): Promise<Response> {
  const blocked = guard(req); if (blocked) return blocked;
  const raw = (new URL(req.url).searchParams.get('flight') ?? '').trim();
  const p = activeProvider();
  if (!raw) return fail({ error: 'Enter a flight number, e.g. BA75', code: 'bad_request' }, 400);
  let callsigns: string[]; let airline: FlightTrackResponse['airline'] = null;
  if (p.info.demo && /^DEMO\d{3}$/i.test(raw)) {
    callsigns = [raw.toUpperCase()];
  } else {
    const q = parseFlightQuery(raw);
    if (!q) return fail({ error: 'Enter a flight number like BA75, AF128 or DL123', code: 'bad_request' }, 400);
    const number = q.number.replace(/^0+(?=\d)/, '');
    if (q.kind === 'iata') {
      const a = findAirline(q.designator);
      if (!a) return fail({ error: `Airline ${q.designator} isn't in the FLYAWAY airline directory, so its ICAO callsign prefix can't be determined. Try the ICAO form, e.g. BAW75.`, code: 'bad_request' }, 400);
      airline = { iata: a.iata, icao: a.icao, name: a.name };
      callsigns = [`${a.icao}${number}`];
    } else {
      const a = AIRLINES.find((x) => x.icao === q.designator);
      if (a) airline = { iata: a.iata, icao: a.icao, name: a.name };
      callsigns = [`${q.designator}${number}`];
    }
  }
  try {
    // Global snapshot is shared across all callsign searches for the cache TTL.
    const { value } = await cached(`trk:global:${p.info.name}`, () => p.inBounds({ lamin: -90, lomin: -180, lamax: 90, lomax: 180 }, fetchImpl));
    const want = new Set(callsigns);
    const matches = value.aircraft.filter((a) => a.callsign && want.has(a.callsign)).map((a) => ({ aircraft: a, matchedBy: 'callsign' as const, callsign: a.callsign! }));
    const body: FlightTrackResponse = {
      query: raw.toUpperCase(), callsigns, airline, matches, provider: p.info, fetchedAt: new Date().toISOString(),
      note: 'Matched by ATC callsign. Airlines usually, but not always, use the flight number as the callsign; some use alphanumeric callsigns that cannot be matched this way.',
    };
    return json(body, 200, headers(false));
  } catch (e) { return providerFail(e, 'flight'); }
}

/** GET /api/tracking/track?icao24= — provider track history (flown path), when the provider supports it. */
export async function trackHandler(req: Request, fetchImpl?: typeof fetch): Promise<Response> {
  const blocked = guard(req); if (blocked) return blocked;
  const hex = (new URL(req.url).searchParams.get('icao24') ?? '').trim().toLowerCase();
  if (!ICAO24_RE.test(hex)) return fail({ error: 'icao24 must be a 6-character hexadecimal address', code: 'bad_request' }, 400);
  const p = activeProvider();
  if (!p.track) return fail({ error: 'Flight path history is not available from the current provider.', code: 'not_found' }, 404);
  try {
    const { value, hit } = await cached(`trk:track:${p.info.name}:${hex}`, () => p.track!(hex, fetchImpl));
    const body: TrackResponse = { icao24: hex, points: value, provider: p.info, fetchedAt: new Date().toISOString() };
    return json(body, 200, headers(hit));
  } catch (e) { return providerFail(e, 'track'); }
}
