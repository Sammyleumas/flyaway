// FLYAWAY — shared flight types and OAG response normalisation.
// Pure TypeScript (no Node / browser APIs) so it can be imported by
// Vercel Functions (api/), the React app (types only) and unit tests.
//
// OAG v2 renamed several properties relative to v1. Field paths below are
// therefore resolved defensively from a list of candidates, and every value
// is optional: if OAG does not send a field, we render nothing for it rather
// than inventing data.

export interface FlightTimeSet {
  /** Local wall-clock date-time at the airport, as given by OAG (no offset applied). */
  scheduled?: string;
  estimated?: string;
  actual?: string;
  /** Gate times (out/in) when supplied by the status feed. */
  estimatedGate?: string;
  actualGate?: string;
}

export interface FlightPoint {
  iata?: string;
  icao?: string;
  terminal?: string;
  gate?: string;
  /** Airport-local wall-clock times exactly as supplied by the provider (no conversion applied). */
  times: FlightTimeSet;
  /** UTC times when the provider supplies them ("YYYY-MM-DDTHH:mm", implicitly Z). */
  timesUtc: FlightTimeSet;
}

export interface Flight {
  /** OAG schedule instance key, used for single-flight lookup. */
  key?: string;
  /** Departure date (YYYY-MM-DD, local) used for single-flight lookup. */
  departureDate?: string;
  carrierIata?: string;
  carrierIcao?: string;
  /** Only set when OAG itself supplies a carrier name. */
  carrierName?: string;
  flightNumber?: string;
  departure: FlightPoint;
  arrival: FlightPoint;
  durationMinutes?: number;
  stops?: number;
  aircraftIata?: string;
  aircraftIcao?: string;
  /** Operating carrier when the provider identifies it and it differs from the marketing carrier. */
  operatingCarrierIata?: string;
  operatingFlightNumber?: string;
  /** Great-circle distance in km, only when supplied. */
  distanceKm?: number;
  /** Intermediate stop airports (IATA) for multi-leg flights, only when supplied. */
  intermediateAirports?: string[];
  /** Raw provider status text — mapped to a category by shared/status.ts. */
  status?: string;
  serviceType?: string;
  codeshares?: string[];
  lastUpdated?: string;
}

export interface FlightPage {
  flights: Flight[];
  /** Opaque cursors: OAG paging.next / paging.previous URLs, passed back to our API only. */
  next?: string;
  previous?: string;
  count: number;
  /** paging.totalCount / totalPages when OAG supplies them. */
  totalCount?: number;
  totalPages?: number;
  source: 'oag';
  fetchedAt: string;
}

export interface ApiError {
  error: string;
  code:
    | 'bad_request'
    | 'not_configured'
    | 'unauthorized'
    | 'rate_limited'
    | 'upstream_error'
    | 'upstream_unavailable'
    | 'timeout'
    | 'invalid_response'
    | 'not_found';
  /** Upstream HTTP status (number only — upstream bodies are never forwarded). */
  status?: number;
  detail?: string;
}

// ---------- validation ----------

export const IATA_AIRPORT = /^[A-Z]{3}$/;
export const IATA_CARRIER = /^[A-Z0-9]{2}$/;
export const FLIGHT_NUMBER = /^\d{1,4}[A-Z]?$/;
export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDate(d: string): boolean {
  if (!ISO_DATE.test(d)) return false;
  const t = Date.parse(d + 'T00:00:00Z');
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === d;
}

export interface SearchInput {
  from?: string;
  to?: string;
  date?: string;
  carrier?: string;
  flightNumber?: string;
  limit?: number;
}

export function validateSearch(input: SearchInput): string | null {
  const { from, to, date, carrier, flightNumber } = input;
  if (!date) return 'date is required (YYYY-MM-DD)';
  if (!isValidDate(date)) return 'date must be a valid YYYY-MM-DD date';
  const byRoute = from || to;
  const byFlight = carrier || flightNumber;
  if (!byRoute && !byFlight) return 'Provide an origin and destination, or a carrier and flight number';
  if (byRoute && !byFlight && !from) return 'origin is required (3-letter IATA airport code)';
  if (byRoute && !byFlight && !to) return 'destination is required (3-letter IATA airport code)';
  if (from && !IATA_AIRPORT.test(from)) return 'from must be a 3-letter IATA airport code';
  if (to && !IATA_AIRPORT.test(to)) return 'to must be a 3-letter IATA airport code';
  if (from && to && from === to) return 'Origin and destination must differ';
  if (carrier && !IATA_CARRIER.test(carrier)) return 'carrier must be a 2-character IATA code';
  if (flightNumber && !FLIGHT_NUMBER.test(flightNumber)) return 'flightNumber must be 1–4 digits';
  if (flightNumber && !carrier) return 'flightNumber requires a carrier';
  return null;
}

export const OAG_BASE = 'https://api.oag.com/flight-instances/';

/** Build the documented OAG v2 query for a search. */
export function buildSearchParams(input: SearchInput): URLSearchParams {
  const p = new URLSearchParams();
  // Window: the full local departure day.
  p.set('DepartureDateTime', `${input.date}T00:00/${input.date}T23:59`);
  if (input.from) p.set('DepartureAirport', input.from);
  if (input.to) p.set('ArrivalAirport', input.to);
  if (input.carrier) p.set('CarrierCode', input.carrier);
  if (input.flightNumber) p.set('FlightNumber', input.flightNumber);
  p.set('CodeType', 'IATA');
  p.set('Content', 'Status');
  p.set('Limit', String(Math.min(Math.max(input.limit ?? 25, 1), 100)));
  p.set('version', 'v2');
  return p;
}

/**
 * Only follow paging URLs that point back at OAG's Flight Info (/flight-instances, `After=` cursor)
 * or Schedules (/flights, `cursor=`) APIs. Prevents the API route being used as an open proxy
 * (and from leaking the Subscription-Key to another host).
 */
export function isSafeOagCursor(url: string): boolean {
  try {
    const u = new URL(url);
    return (
      u.protocol === 'https:' &&
      u.hostname === 'api.oag.com' &&
      !u.username && !u.password && (u.port === '' || u.port === '443') &&
      /^\/(flight-instances|flights)\/?$/i.test(u.pathname)
    );
  } catch {
    return false;
  }
}

// ---------- normalisation ----------

type Json = unknown;

function get(obj: Json, path: string): Json {
  let cur: Json = obj;
  for (const part of path.split('.')) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, Json>)[part];
  }
  return cur;
}

function str(obj: Json, ...paths: string[]): string | undefined {
  for (const p of paths) {
    const v = get(obj, p);
    if (typeof v === 'string' && v.trim() !== '') return v.trim();
    if (typeof v === 'number') return String(v);
  }
  return undefined;
}

function num(obj: Json, ...paths: string[]): number | undefined {
  for (const p of paths) {
    const v = get(obj, p);
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  }
  return undefined;
}

/** Join an OAG local date + time pair ("2026-11-30", "22:35") into "2026-11-30T22:35". */
function dt(obj: Json, base: string): string | undefined {
  const combined = str(obj, `${base}.local`, `${base}.dateTimeLocal`, `${base}.localDateTime`);
  if (combined && combined.includes('T')) return combined;
  const date = str(obj, `${base}.date.local`, `${base}.dateLocal`);
  const time = str(obj, `${base}.time.local`, `${base}.timeLocal`);
  if (date && time) return `${date}T${time}`;
  return combined ?? undefined;
}

/** UTC counterpart of dt(): "YYYY-MM-DD" + "HH:mm" from *.utc fields. */
function dtUtc(obj: Json, base: string): string | undefined {
  const combined = str(obj, `${base}.utc`, `${base}.dateTimeUtc`, `${base}.utcDateTime`);
  if (combined && combined.includes('T')) return combined.replace(/Z$/, '').slice(0, 16);
  const date = str(obj, `${base}.date.utc`, `${base}.dateUtc`);
  const time = str(obj, `${base}.time.utc`, `${base}.timeUtc`);
  return date && time ? `${date}T${time}` : undefined;
}

function point(rec: Json, side: 'departure' | 'arrival', status: Json): FlightPoint {
  const gateKey = side === 'departure' ? 'outGate' : 'inGate';
  const ground = side === 'departure' ? 'offGround' : 'onGround';
  return {
    timesUtc: {
      scheduled: dtUtc(rec, side) ?? dtUtc(status, `${side}.scheduledTime`),
      estimated: dtUtc(status, `${side}.estimatedTime.${ground}`) ?? dtUtc(status, `${side}.estimatedTime`),
      estimatedGate: dtUtc(status, `${side}.estimatedTime.${gateKey}`),
      actual: dtUtc(status, `${side}.actualTime.${ground}`) ?? dtUtc(status, `${side}.actualTime`),
      actualGate: dtUtc(status, `${side}.actualTime.${gateKey}`),
    },
    iata: str(rec, `${side}.airport.iata`, `${side}.airport.iataCode`, `${side}.airportCode`),
    icao: str(rec, `${side}.airport.icao`, `${side}.airport.icaoCode`),
    terminal: str(status, `${side}.terminal`) ?? str(rec, `${side}.terminal`),
    gate: str(status, `${side}.gate`) ?? str(rec, `${side}.gate`),
    times: {
      scheduled: dt(rec, side) ?? dt(rec, `${side}.scheduled`) ?? dt(status, `${side}.scheduledTime`),
      estimated:
        dt(status, `${side}.estimatedTime.${side === 'departure' ? 'offGround' : 'onGround'}`) ??
        dt(status, `${side}.estimatedTime`),
      estimatedGate: dt(status, `${side}.estimatedTime.${gateKey}`),
      actual:
        dt(status, `${side}.actualTime.${side === 'departure' ? 'offGround' : 'onGround'}`) ??
        dt(status, `${side}.actualTime`),
      actualGate: dt(status, `${side}.actualTime.${gateKey}`),
    },
  };
}

function list(obj: Json, ...paths: string[]): string[] | undefined {
  for (const p of paths) {
    const v = get(obj, p);
    if (Array.isArray(v)) {
      const out = v.map((x) => (typeof x === 'string' ? x : str(x, 'iata'))).filter((x): x is string => !!x && IATA_AIRPORT.test(x));
      if (out.length) return out;
    }
  }
  return undefined;
}

/** Operating carrier — only reported when supplied and different from the marketing flight. */
function operating(rec: Json, carrier?: string, fn?: string) {
  const oc = str(rec, 'operating.carrier.iata', 'codeshare.operatingCarrier.iata', 'operatingCarrier.iata', 'codeshare.jointOperationAirlineDesignators.0');
  const of = str(rec, 'operating.flightNumber', 'codeshare.operatingCarrier.flightNumber', 'operatingCarrier.flightNumber');
  if (!oc || (oc === carrier && (!of || of === fn))) return {};
  return { operatingCarrierIata: oc, operatingFlightNumber: of };
}

/** Latest status block: OAG returns statusDetails as an array; prefer the last (most recent) entry. */
function latestStatus(rec: Json): Json {
  const sd = get(rec, 'statusDetails');
  if (Array.isArray(sd) && sd.length) return sd[sd.length - 1];
  if (sd && typeof sd === 'object') return sd;
  return {};
}

export function normalizeFlight(rec: Json): Flight | null {
  if (!rec || typeof rec !== 'object') return null;
  const status = latestStatus(rec);
  const departure = point(rec, 'departure', status);
  const arrival = point(rec, 'arrival', status);
  const flightNumber = str(rec, 'flightNumber', 'flightNo');
  const carrierIata = str(rec, 'carrier.iata', 'carrier.iataCode', 'carrierCode.iata');
  // A record without carrier/flight number or endpoints is not renderable.
  if (!flightNumber && !carrierIata && !departure.iata && !arrival.iata) return null;

  const codeshareRaw = get(rec, 'codeshare.marketingCodeshares') ?? get(rec, 'codeshares');
  const codeshares = Array.isArray(codeshareRaw)
    ? codeshareRaw
        .map((c) => {
          const cc = str(c, 'carrier.iata', 'carrierCode');
          const fn = str(c, 'flightNumber');
          return cc && fn ? `${cc}${fn}` : undefined;
        })
        .filter((x): x is string => !!x)
    : undefined;

  const departureDate =
    str(rec, 'departure.date.local', 'departure.dateLocal') ?? departure.times.scheduled?.slice(0, 10);

  return {
    key: str(rec, 'scheduleInstanceKey', 'flightInstanceKey'),
    departureDate,
    carrierIata,
    carrierIcao: str(rec, 'carrier.icao', 'carrier.icaoCode'),
    carrierName: str(rec, 'carrier.name', 'carrierName'),
    flightNumber,
    departure,
    arrival,
    durationMinutes: num(rec, 'elapsedTime', 'flightDuration', 'duration'),
    stops: num(rec, 'segmentInfo.numberOfStops', 'numberOfStops', 'stops'),
    aircraftIata: str(rec, 'aircraftType.iata', 'equipment.iata'),
    aircraftIcao: str(rec, 'aircraftType.icao', 'equipment.icao'),
    ...operating(rec, carrierIata, flightNumber),
    distanceKm: num(rec, 'distance.accumulatedGreatCircleKilometers', 'distance.km', 'distanceKm'),
    intermediateAirports: list(rec, 'segmentInfo.intermediateAirports.iata', 'segmentInfo.intermediateAirports'),
    status: str(status, 'state', 'status') ?? str(rec, 'flightStatus', 'status'),
    serviceType: str(rec, 'serviceType.iata', 'serviceType'),
    codeshares: codeshares && codeshares.length ? codeshares : undefined,
    lastUpdated: str(status, 'updatedAt', 'lastUpdated') ?? str(rec, 'statusDetails.0.updatedAt'),
  };
}

/** Validate the envelope of an OAG list response. Throws on unexpected shape. */
export function normalizePage(body: Json, fetchedAt = new Date().toISOString()): FlightPage {
  if (!body || typeof body !== 'object') throw new Error('Response is not a JSON object');
  const data = get(body, 'data');
  if (!Array.isArray(data)) throw new Error('Response is missing a data[] array');
  const flights = data.map(normalizeFlight).filter((f): f is Flight => !!f);
  const next = str(body, 'paging.next');
  const previous = str(body, 'paging.previous');
  return {
    flights,
    next: next && isSafeOagCursor(next) ? next : undefined,
    previous: previous && isSafeOagCursor(previous) ? previous : undefined,
    count: flights.length,
    totalCount: num(body, 'paging.totalCount'),
    totalPages: num(body, 'paging.totalPages'),
    source: 'oag',
    fetchedAt,
  };
}

/** Core display fields that are absent from this record (used to show an "unavailable" notice, never to fill gaps). */
export function missingCoreFields(f: Flight): string[] {
  const missing: string[] = [];
  if (!f.carrierIata) missing.push('airline');
  if (!f.flightNumber) missing.push('flight number');
  if (!f.departure.iata) missing.push('departure airport');
  if (!f.arrival.iata) missing.push('arrival airport');
  if (!f.departure.times.scheduled) missing.push('departure time');
  if (!f.arrival.times.scheduled) missing.push('arrival time');
  if (f.durationMinutes == null) missing.push('duration');
  if (!f.aircraftIata && !f.aircraftIcao) missing.push('aircraft');
  return missing;
}

/** Stable identity for de-duplicating results across pages. */
export function flightIdentity(f: Flight): string {
  return f.key ?? `${f.carrierIata}|${f.flightNumber}|${f.departure.iata}|${f.departure.times.scheduled}|${f.arrival.iata}`;
}
