// OpenSky Network adapter — https://openskynetwork.github.io/opensky-api/rest.html
// GET /api/states/all  (optional lamin/lomin/lamax/lomax, icao24, extended=1)
// State vector indices: 0 icao24, 1 callsign, 2 origin_country, 3 time_position, 4 last_contact, 5 longitude,
// 6 latitude, 7 baro_altitude, 8 on_ground, 9 velocity, 10 true_track, 11 vertical_rate, 12 sensors,
// 13 geo_altitude, 14 squawk, 15 spi, 16 position_source, 17 category (extended only).
// Auth: OAuth2 client credentials (OPENSKY_CLIENT_ID / OPENSKY_CLIENT_SECRET); anonymous access is used when unset
// (lower daily credits and coarser time resolution). Terms: non-commercial use unless licensed by OpenSky.
import { finiteOrNull, headingOrNull, ICAO24_RE, isValidLatLon, normalizeCallsign, type AircraftPosition, type BBox, type TrackPoint } from '../../shared/tracking.ts';
import { safeFetch } from './http.ts';
import { ProviderError, type ProviderPage, type TrackingProvider } from './types.ts';

const API = 'https://opensky-network.org/api';
const TOKEN_URL = 'https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token';
const HOSTS = ['opensky-network.org', 'auth.opensky-network.org'];

let token: { value: string; expires: number } | null = null;
export function _resetOpenSkyToken() { token = null; }

async function authHeader(fetchImpl?: typeof fetch): Promise<Record<string, string>> {
  const id = process.env.OPENSKY_CLIENT_ID, secret = process.env.OPENSKY_CLIENT_SECRET;
  if (!id || !secret) return {};
  if (token && token.expires > Date.now() + 30_000) return { Authorization: `Bearer ${token.value}` };
  const res = await safeFetch(TOKEN_URL, HOSTS, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: secret }),
  }, fetchImpl);
  if (!res.ok) throw new ProviderError(res.status === 400 || res.status === 401 ? 'unauthorized' : 'upstream_error', undefined, res.status);
  const j = (await res.json().catch(() => null)) as { access_token?: string; expires_in?: number } | null;
  if (!j?.access_token) throw new ProviderError('invalid_response');
  token = { value: j.access_token, expires: Date.now() + (j.expires_in ?? 1800) * 1000 };
  return { Authorization: `Bearer ${token.value}` };
}

async function get(path: string, params: URLSearchParams, fetchImpl?: typeof fetch): Promise<unknown> {
  const res = await safeFetch(`${API}${path}?${params}`, HOSTS, { headers: { Accept: 'application/json', ...(await authHeader(fetchImpl)) } }, fetchImpl);
  if (res.status === 401 || res.status === 403) { token = null; throw new ProviderError('unauthorized', undefined, res.status); }
  if (res.status === 429) throw new ProviderError('rate_limited', res.headers.get('X-Rate-Limit-Retry-After-Seconds') ?? undefined, 429);
  if (res.status === 404) throw new ProviderError('not_found', undefined, 404);
  if (!res.ok) throw new ProviderError('upstream_error', undefined, res.status);
  try { return await res.json(); } catch { throw new ProviderError('invalid_response'); }
}

const iso = (s: unknown) => (typeof s === 'number' && Number.isFinite(s) && s > 0 ? new Date(s * 1000).toISOString() : null);

export function normalizeStates(body: unknown): ProviderPage {
  if (!body || typeof body !== 'object' || !('states' in body)) throw new ProviderError('invalid_response');
  const { states, time } = body as { states: unknown; time?: unknown };
  if (states === null) return { aircraft: [], providerTime: iso(time), discarded: 0 }; // OpenSky returns null when empty
  if (!Array.isArray(states)) throw new ProviderError('invalid_response');
  const seen = new Set<string>();
  const aircraft: AircraftPosition[] = [];
  let discarded = 0;
  for (const s of states) {
    if (!Array.isArray(s)) { discarded++; continue; }
    const hex = typeof s[0] === 'string' ? s[0].trim().toLowerCase() : '';
    const lat = s[6], lon = s[5];
    if (!ICAO24_RE.test(hex) || !isValidLatLon(lat, lon) || seen.has(hex)) { discarded++; continue; }
    seen.add(hex);
    aircraft.push({
      id: `opensky:${hex}`, icao24: hex, callsign: normalizeCallsign(typeof s[1] === 'string' ? s[1] : null),
      registration: null, typeCode: null,
      originCountry: typeof s[2] === 'string' && s[2] ? s[2] : null,
      latitude: lat as number, longitude: lon as number,
      altitudeMeters: finiteOrNull(s[7]), geoAltitudeMeters: finiteOrNull(s[13]),
      groundSpeedMetersPerSecond: finiteOrNull(s[9]), headingDegrees: headingOrNull(s[10]),
      verticalRateMetersPerSecond: finiteOrNull(s[11]), onGround: typeof s[8] === 'boolean' ? s[8] : null,
      squawk: typeof s[14] === 'string' && s[14] ? s[14] : null,
      lastUpdated: iso(s[3]), lastContact: iso(s[4]), provider: 'OpenSky Network',
    });
  }
  return { aircraft, providerTime: iso(time), discarded };
}

export const openSky: TrackingProvider = {
  info: { name: 'OpenSky Network', attribution: 'Aircraft data © The OpenSky Network', url: 'https://opensky-network.org', demo: false },
  allowedHosts: HOSTS,
  async inBounds(b: BBox, f) {
    const p = new URLSearchParams();
    if (!(b.lamin === -90 && b.lamax === 90 && b.lomin === -180 && b.lomax === 180))
      for (const [k, v] of Object.entries(b)) p.set(k, String(v));
    return normalizeStates(await get('/states/all', p, f));
  },
  async byIcao24(hex, f) {
    const p = new URLSearchParams();
    hex.forEach((h) => p.append('icao24', h));
    return normalizeStates(await get('/states/all', p, f));
  },
  async byCallsign(callsigns, f) {
    // OpenSky has no callsign filter: scan the global snapshot (4 credits) — callers cache this aggressively.
    const all = normalizeStates(await get('/states/all', new URLSearchParams(), f));
    const want = new Set(callsigns);
    return { ...all, aircraft: all.aircraft.filter((a) => a.callsign && want.has(a.callsign)) };
  },
  async track(icao24, f) {
    // /tracks/all is documented as experimental; path = [time, lat, lon, baro_altitude, true_track, on_ground]
    const body = await get('/tracks/all', new URLSearchParams({ icao24, time: '0' }), f) as { path?: unknown };
    if (!body || !Array.isArray(body.path)) throw new ProviderError('invalid_response');
    const pts: TrackPoint[] = [];
    for (const p of body.path) {
      if (!Array.isArray(p) || !isValidLatLon(p[1], p[2])) continue;
      const t = iso(p[0]); if (!t) continue;
      pts.push({ time: t, latitude: p[1], longitude: p[2], altitudeMeters: finiteOrNull(p[3]), headingDegrees: headingOrNull(p[4]), onGround: typeof p[5] === 'boolean' ? p[5] : null });
    }
    return pts;
  },
};
