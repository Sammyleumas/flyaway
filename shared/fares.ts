// FLYAWAY — fares (prices + booking links). Provider: Ignav (https://ignav.com/docs).
// Fares are a separate data service from schedules (OAG) and positions (OpenSky).
// Prices are quotes from the provider at fetch time; the booking site is the source of truth for the final price.

export type CabinClass = 'economy' | 'premium_economy' | 'business' | 'first';
export const CABINS: CabinClass[] = ['economy', 'premium_economy', 'business', 'first'];

export interface FareSegment {
  carrier: string | null;          // marketing carrier (IATA)
  flightNumber: string | null;
  from: string | null;
  to: string | null;
  departureLocal: string | null;   // as supplied (airport-local)
  arrivalLocal: string | null;
  departureUtc: string | null;
  arrivalUtc: string | null;
  durationMinutes: number | null;
  aircraft: string | null;
}
export interface FareLeg { segments: FareSegment[]; durationMinutes: number | null; stops: number }
export type PriceStatus = 'verified' | 'unverified' | null;
export interface FarePrice { amount: number; currency: string | null; status: PriceStatus }
export interface FareBags { carryOn: number | null; checked: number | null }
export interface FareOffer {
  id: string;                      // provider id (ignav_id) — used for booking links
  /** Provider price. status: 'verified' | 'unverified' as reported by Ignav; null when not supplied. */
  price: FarePrice | null;
  /** Included bags per Ignav's `bags` object; null when the provider omits it (never assumed). */
  bags: FareBags | null;
  outbound: FareLeg;
  inbound: FareLeg | null;
  cabinClass: string | null;
  requiresSelfTransfer: boolean | null;
  carriers: string[];
}
export interface FareSearchResponse {
  offers: FareOffer[];
  provider: { name: 'Ignav'; url: string };
  query: FareQuery;
  fetchedAt: string;
  discarded: number;
}
export interface FareQuery {
  origin: string; destination: string; departureDate: string; returnDate?: string;
  adults: number; children: number; infantsInSeat: number; infantsOnLap: number;
  cabinClass: CabinClass; maxStops?: 0 | 1 | 2; market?: string;
}
export interface BookingLink { provider: string; providerType: string | null; fareName: string | null; price: FarePrice | null; url: string; group: number }
export interface BookingLinksResponse {
  id: string;
  /** Itinerary as re-confirmed by the provider at lookup time (null if not returned). */
  itinerary: FareOffer | null;
  links: BookingLink[];
  /** Number of booking groups; >1 means the trip needs separate bookings. */
  groups: number;
  fetchedAt: string;
}

const IATA = /^[A-Z]{3}$/, DATE = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (d: string) => DATE.test(d) && new Date(Date.parse(d + 'T00:00:00Z')).toISOString().slice(0, 10) === d;

export function parseFareQuery(q: URLSearchParams, today = new Date().toISOString().slice(0, 10)): FareQuery | string {
  const origin = (q.get('origin') ?? '').trim().toUpperCase(), destination = (q.get('destination') ?? '').trim().toUpperCase();
  const departureDate = (q.get('date') ?? '').trim(), returnDate = (q.get('return') ?? '').trim() || undefined;
  if (!IATA.test(origin)) return 'origin must be a 3-letter IATA airport code';
  if (!IATA.test(destination)) return 'destination must be a 3-letter IATA airport code';
  if (origin === destination) return 'Origin and destination must differ';
  if (!validDate(departureDate)) return 'date must be a valid YYYY-MM-DD date';
  if (departureDate < today) return 'Departure date cannot be in the past';
  if (returnDate && (!validDate(returnDate) || returnDate < departureDate)) return 'return must be a valid date on or after the departure date';
  const int = (k: string, d: number) => { const v = q.get(k); return v === null || v === '' ? d : Number(v); };
  const adults = int('adults', 1), children = int('children', 0), infantsInSeat = int('infantsInSeat', 0), infantsOnLap = int('infantsOnLap', 0);
  for (const [k, v, min] of [['adults', adults, 1], ['children', children, 0], ['infantsInSeat', infantsInSeat, 0], ['infantsOnLap', infantsOnLap, 0]] as const)
    if (!Number.isInteger(v) || v < min || v > 9) return `${k} must be a whole number between ${min} and 9`;
  if (adults + children + infantsInSeat + infantsOnLap > 9) return 'A maximum of 9 passengers is allowed';
  if (infantsOnLap > adults) return 'Each lap infant must travel with an adult';
  const cabin = (q.get('cabin') ?? 'economy') as CabinClass;
  if (!CABINS.includes(cabin)) return 'cabin must be economy, premium_economy, business or first';
  const ms = q.get('maxStops');
  if (ms !== null && !['0', '1', '2'].includes(ms)) return 'maxStops must be 0, 1 or 2';
  const market = q.get('market')?.trim().toUpperCase();
  if (market && !/^[A-Z]{2}$/.test(market)) return 'market must be a 2-letter country code';
  return { origin, destination, departureDate, ...(returnDate ? { returnDate } : {}), adults, children, infantsInSeat, infantsOnLap, cabinClass: cabin, ...(ms !== null ? { maxStops: Number(ms) as 0 | 1 | 2 } : {}), ...(market ? { market } : {}) };
}

// ---------- defensive normalisation (Ignav's full schema is not verified; unknown fields are left null) ----------
type J = unknown;
const get = (o: J, p: string): J => p.split('.').reduce<J>((c, k) => (c && typeof c === 'object' ? (c as Record<string, J>)[k] : undefined), o);
const s = (o: J, ...ps: string[]) => { for (const p of ps) { const v = get(o, p); if (typeof v === 'string' && v.trim()) return v.trim(); if (typeof v === 'number') return String(v); } return null; };
const n = (o: J, ...ps: string[]) => { for (const p of ps) { const v = get(o, p); if (typeof v === 'number' && Number.isFinite(v)) return v; if (typeof v === 'string' && v.trim() && Number.isFinite(Number(v))) return Number(v); } return null; };

/** Ignav price = {amount, currency, status}. Zero/negative amounts are placeholders, not fares → null. */
export function parsePrice(p: J, fallbackCurrency: string | null = null): FarePrice | null {
  if (typeof p === 'number' && Number.isFinite(p) && p > 0) return { amount: p, currency: fallbackCurrency, status: null };
  const amount = n(p, 'amount', 'total', 'value', 'price');
  if (amount === null || amount <= 0) return null;
  const currency = s(p, 'currency', 'currency_code') ?? fallbackCurrency;
  const st = s(p, 'status');
  return { amount, currency: currency && /^[A-Z]{3}$/.test(currency) ? currency : null, status: st === 'verified' || st === 'unverified' ? st : null };
}

function parseBags(b: J): FareBags | null {
  if (!b || typeof b !== 'object') return null;
  const carryOn = n(b, 'carry_on', 'carry_on_bags'), checked = n(b, 'checked', 'checked_bags');
  return carryOn === null && checked === null ? null : { carryOn, checked };
}

function segment(x: J): FareSegment {
  return {
    carrier: s(x, 'marketing_carrier_code', 'carrier_code', 'airline_code'),
    flightNumber: s(x, 'flight_number'),
    from: s(x, 'origin', 'origin.code', 'departure_airport', 'departure_airport_code', 'from'),
    to: s(x, 'destination', 'destination.code', 'arrival_airport', 'arrival_airport_code', 'to'),
    departureLocal: s(x, 'departure_time_local', 'departure_local', 'departure_time', 'departure.local'),
    arrivalLocal: s(x, 'arrival_time_local', 'arrival_local', 'arrival_time', 'arrival.local'),
    departureUtc: s(x, 'departure_time_utc', 'departure_utc', 'departure.utc'),
    arrivalUtc: s(x, 'arrival_time_utc', 'arrival_utc', 'arrival.utc'),
    durationMinutes: n(x, 'duration_minutes'),
    aircraft: s(x, 'aircraft', 'aircraft.name', 'aircraft_code'),
  };
}
function leg(x: J): FareLeg | null {
  const segs = get(x, 'segments');
  if (!Array.isArray(segs) || !segs.length) return null;
  const segments = segs.map(segment);
  return { segments, durationMinutes: n(x, 'duration_minutes'), stops: segments.length - 1 };
}

export function normalizeItinerary(it: J, topCurrency: string | null = null): FareOffer | null {
  const id = s(it, 'ignav_id'); const outbound = leg(get(it, 'outbound'));
  if (!id || !outbound) return null;
  const inbound = leg(get(it, 'inbound'));
  const carriers = [...new Set([...outbound.segments, ...(inbound?.segments ?? [])].map((x) => x.carrier).filter((c): c is string => !!c))];
  return { id, price: parsePrice(get(it, 'price'), topCurrency), bags: parseBags(get(it, 'bags')), outbound, inbound, cabinClass: s(it, 'cabin_class'),
    requiresSelfTransfer: typeof get(it, 'requires_self_transfer') === 'boolean' ? (get(it, 'requires_self_transfer') as boolean) : null, carriers };
}

export function normalizeFares(body: J, query: FareQuery, fetchedAt = new Date().toISOString()): FareSearchResponse {
  const list = get(body, 'itineraries');
  if (!Array.isArray(list)) throw new Error('missing itineraries[]');
  const topCurrency = s(body, 'currency');
  const offers: FareOffer[] = []; let discarded = 0;
  const seen = new Set<string>();
  for (const it of list) {
    const id = s(it, 'ignav_id'); const outbound = leg(get(it, 'outbound'));
    if (!id || !outbound || seen.has(id)) { discarded++; continue; }
    seen.add(id);
    const inbound = leg(get(it, 'inbound'));
    const carriers = [...new Set([...outbound.segments, ...(inbound?.segments ?? [])].map((x) => x.carrier).filter((c): c is string => !!c))];
    offers.push({ id, price: parsePrice(get(it, 'price'), topCurrency), bags: parseBags(get(it, 'bags')), outbound, inbound, cabinClass: s(it, 'cabin_class'),
      requiresSelfTransfer: typeof get(it, 'requires_self_transfer') === 'boolean' ? (get(it, 'requires_self_transfer') as boolean) : null, carriers });
  }
  return { offers, provider: { name: 'Ignav', url: 'https://ignav.com' }, query, fetchedAt, discarded };
}

/** A booking URL is passed through only if it is a well-formed https URL with a public hostname. Kept verbatim (provider parameters preserved). */
export function isSafeBookingUrl(url: string): boolean {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' || u.username || u.password) return false;
    const h = u.hostname;
    if (!h.includes('.') || h === 'localhost' || /^(\d+\.){3}\d+$/.test(h) || h.startsWith('[')) return false;
    return true;
  } catch { return false; }
}

export function normalizeBookingLinks(body: J, id: string): BookingLinksResponse {
  const opts = get(body, 'booking_options');
  if (!Array.isArray(opts)) throw new Error('missing booking_options[]');
  const links: BookingLink[] = [];
  opts.forEach((o, group) => {
    const ls = get(o, 'links');
    if (!Array.isArray(ls)) return;
    for (const l of ls) {
      const url = s(l, 'url');
      if (!url || !isSafeBookingUrl(url)) continue;
      links.push({ provider: s(l, 'provider_name') ?? 'Booking site', providerType: s(l, 'provider_type'), fareName: s(l, 'fare_name'), price: parsePrice(get(l, 'price')), url, group });
    }
  });
  return { id, itinerary: normalizeItinerary(get(body, 'itinerary')), links, groups: new Set(links.map((l) => l.group)).size, fetchedAt: new Date().toISOString() };
}

// ---------- journey maths (derived only from provider UTC times / durations) ----------
const utcMs = (v: string | null) => { if (!v) return NaN; const m = v.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/); return m ? Date.parse(`${m[1]}T${m[2]}:00Z`) : NaN; };

/** Layovers between consecutive segments, in minutes, from provider UTC times. null when UTC times are missing. */
export function layovers(l: FareLeg): { at: string | null; minutes: number | null; changesAirport: boolean }[] {
  return l.segments.slice(1).map((next, i) => {
    const prev = l.segments[i];
    const a = utcMs(prev.arrivalUtc), d = utcMs(next.departureUtc);
    return { at: prev.to, minutes: Number.isNaN(a) || Number.isNaN(d) ? null : Math.round((d - a) / 60000), changesAirport: !!(prev.to && next.from && prev.to !== next.from) };
  });
}

/** Total leg minutes: provider leg duration, else first-departure → last-arrival from UTC times. */
export function legMinutes(l: FareLeg): number | null {
  if (l.durationMinutes != null) return l.durationMinutes;
  const a = utcMs(l.segments[0].departureUtc), b = utcMs(l.segments[l.segments.length - 1].arrivalUtc);
  return Number.isNaN(a) || Number.isNaN(b) ? null : Math.round((b - a) / 60000);
}
