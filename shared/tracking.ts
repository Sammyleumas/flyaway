// FLYAWAY — provider-agnostic aircraft tracking model + validation.
// Positions only ever come from a tracking provider (ADS-B/MLAT). Schedules (OAG) are never converted into positions.

export interface AircraftPosition {
  /** Stable id: provider + ICAO24 (or callsign when no ICAO24). */
  id: string;
  callsign: string | null;
  icao24: string | null;
  registration: string | null;
  /** Provider-supplied ICAO aircraft type (e.g. B789) — only when the provider sends it. */
  typeCode: string | null;
  originCountry: string | null;
  latitude: number;
  longitude: number;
  /** Barometric altitude in metres; null = not supplied (0 is a real value). */
  altitudeMeters: number | null;
  geoAltitudeMeters: number | null;
  groundSpeedMetersPerSecond: number | null;
  /** True track over ground, degrees clockwise from north; null = not supplied. */
  headingDegrees: number | null;
  verticalRateMetersPerSecond: number | null;
  onGround: boolean | null;
  squawk: string | null;
  /** Provider timestamp of this position (ISO). */
  lastUpdated: string | null;
  /** Provider timestamp of the last message of any kind (ISO). */
  lastContact: string | null;
  provider: string;
}

export interface ProviderInfo { name: string; attribution: string; url: string; demo: boolean }

export interface AircraftListResponse {
  aircraft: AircraftPosition[];
  provider: ProviderInfo;
  /** Provider snapshot time (ISO), if supplied. */
  providerTime: string | null;
  /** When FLYAWAY fetched it (ISO). */
  fetchedAt: string;
  truncated: boolean;
  /** Records dropped for missing/invalid coordinates. */
  discarded: number;
}

export interface FlightMatch {
  aircraft: AircraftPosition;
  /** How the aircraft was linked to the searched flight. */
  matchedBy: 'callsign';
  callsign: string;
}

export interface FlightTrackResponse {
  query: string;
  /** Callsigns we searched for (ICAO-style). */
  callsigns: string[];
  airline: { iata: string; icao: string; name: string } | null;
  matches: FlightMatch[];
  provider: ProviderInfo;
  fetchedAt: string;
  note: string;
}

export interface TrackPoint { time: string; latitude: number; longitude: number; altitudeMeters: number | null; headingDegrees: number | null; onGround: boolean | null }
export interface TrackResponse { icao24: string; points: TrackPoint[]; provider: ProviderInfo; fetchedAt: string }

export interface BBox { lamin: number; lomin: number; lamax: number; lomax: number }

// ---------- validation ----------
export const ICAO24_RE = /^[0-9a-f]{6}$/;

export function isValidLatLon(lat: unknown, lon: unknown): boolean {
  return typeof lat === 'number' && typeof lon === 'number' && Number.isFinite(lat) && Number.isFinite(lon)
    && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180 && !(lat === 0 && lon === 0); // 0,0 is a common null-island artefact
}

export function finiteOrNull(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

export function headingOrNull(v: unknown): number | null {
  const n = finiteOrNull(v);
  return n === null || n < 0 || n > 360 ? null : n % 360;
}

export function parseBBox(q: URLSearchParams): BBox | string {
  const vals = ['lamin', 'lomin', 'lamax', 'lomax'].map((k) => q.get(k));
  if (vals.every((v) => v === null)) return { lamin: -90, lomin: -180, lamax: 90, lomax: 180 };
  if (vals.some((v) => v === null || v.trim() === '' || !Number.isFinite(Number(v)))) return 'lamin, lomin, lamax and lomax must all be numbers';
  const [lamin, lomin, lamax, lomax] = vals.map(Number);
  if (lamin < -90 || lamax > 90 || lomin < -180 || lomax > 180) return 'Bounding box is outside valid coordinates';
  if (lamin >= lamax || lomin >= lomax) return 'Bounding box minimums must be less than maximums';
  return { lamin, lomin, lamax, lomax };
}

/** Snap a viewport to a coarse grid so nearby viewports share cache entries (fewer provider credits). */
export function snapBBox(b: BBox, step = 2): BBox {
  const f = (v: number, lo: number, hi: number, up: boolean) => Math.min(hi, Math.max(lo, (up ? Math.ceil : Math.floor)(v / step) * step));
  return { lamin: f(b.lamin, -90, 90, false), lomin: f(b.lomin, -180, 180, false), lamax: f(b.lamax, -90, 90, true), lomax: f(b.lomax, -180, 180, true) };
}

// ---------- flight number → callsign ----------
export interface ParsedFlightQuery { kind: 'iata' | 'icao'; designator: string; number: string }

/** Accepts IATA flight numbers (BA75, U2 1234) or ICAO callsign-style (BAW75). */
export function parseFlightQuery(input: string): ParsedFlightQuery | null {
  const s = input.toUpperCase().replace(/\s+/g, '');
  let m = s.match(/^([A-Z]{3})(\d{1,4}[A-Z]{0,2})$/);
  if (m) return { kind: 'icao', designator: m[1], number: m[2] };
  m = s.match(/^([A-Z0-9]{2})(\d{1,4}[A-Z]?)$/);
  if (m && /[A-Z]/.test(m[1])) return { kind: 'iata', designator: m[1], number: m[2] };
  return null;
}

export const normalizeCallsign = (c: string | null | undefined) => (c ?? '').trim().toUpperCase() || null;

// ---------- freshness ----------
export type Freshness = 'live' | 'recent' | 'stale' | 'unknown';
export const FRESHNESS_LABEL: Record<Freshness, string> = {
  live: 'Live position', recent: 'Last reported position', stale: 'Last reported position (stale)', unknown: 'Position time unknown',
};

/** live ≤ liveSec, recent ≤ staleSec, otherwise stale. Uses the provider's own position timestamp. */
export function classifyFreshness(lastUpdated: string | null, now = Date.now(), liveSec = 60, staleSec = 900): { freshness: Freshness; ageSeconds: number | null } {
  if (!lastUpdated) return { freshness: 'unknown', ageSeconds: null };
  const t = Date.parse(lastUpdated);
  if (Number.isNaN(t)) return { freshness: 'unknown', ageSeconds: null };
  const age = Math.max(0, Math.round((now - t) / 1000));
  return { freshness: age <= liveSec ? 'live' : age <= staleSec ? 'recent' : 'stale', ageSeconds: age };
}

// ---------- units (display only; source values are kept in SI) ----------
export const mToFt = (m: number) => Math.round(m * 3.28084);
export const msToKt = (v: number) => Math.round(v * 1.943844);
export const msToKmh = (v: number) => Math.round(v * 3.6);
export const msToFpm = (v: number) => Math.round(v * 196.8504);
