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
export interface FareOffer {
  id: string;                      // provider id (ignav_id) — used for booking links
  price: { amount: number; currency: string | null } | null;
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
  adults: number; cabinClass: CabinClass; maxStops?: 0 | 1 | 2; market?: string;
}
export interface BookingLink { provider: string; providerType: string | null; fareName: string | null; price: { amount: number; currency: string | null } | null; url: string }
export interface BookingLinksResponse { id: string; links: BookingLink[]; fetchedAt: string }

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
  const adults = Number(q.get('adults') ?? 1);
  if (!Number.isInteger(adults) || adults < 1 || adults > 9) return 'adults must be between 1 and 9';
  const cabin = (q.get('cabin') ?? 'economy') as CabinClass;
  if (!CABINS.includes(cabin)) return 'cabin must be economy, premium_economy, business or first';
  const ms = q.get('maxStops');
  if (ms !== null && !['0', '1', '2'].includes(ms)) return 'maxStops must be 0, 1 or 2';
  const market = q.get('market')?.trim().toUpperCase();
  if (market && !/^[A-Z]{2}$/.test(market)) return 'market must be a 2-letter country code';
  return { origin, destination, departureDate, ...(returnDate ? { returnDate } : {}), adults, cabinClass: cabin, ...(ms !== null ? { maxStops: Number(ms) as 0 | 1 | 2 } : {}), ...(market ? { market } : {}) };
}

// ---------- defensive normalisation (Ignav's full schema is not verified; unknown fields are left null) ----------
type J = unknown;
const get = (o: J, p: string): J => p.split('.').reduce<J>((c, k) => (c && typeof c === 'object' ? (c as Record<string, J>)[k] : undefined), o);
const s = (o: J, ...ps: string[]) => { for (const p of ps) { const v = get(o, p); if (typeof v === 'string' && v.trim()) return v.trim(); if (typeof v === 'number') return String(v); } return null; };
const n = (o: J, ...ps: string[]) => { for (const p of ps) { const v = get(o, p); if (typeof v === 'number' && Number.isFinite(v)) return v; if (typeof v === 'string' && v.trim() && Number.isFinite(Number(v))) return Number(v); } return null; };

export function parsePrice(p: J, fallbackCurrency: string | null = null): { amount: number; currency: string | null } | null {
  if (typeof p === 'number' && Number.isFinite(p) && p > 0) return { amount: p, currency: fallbackCurrency };
  const amount = n(p, 'amount', 'total', 'value', 'price');
  if (amount === null || amount <= 0) return null;
  const currency = s(p, 'currency', 'currency_code') ?? fallbackCurrency;
  return { amount, currency: currency && /^[A-Z]{3}$/.test(currency) ? currency : null };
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
    offers.push({ id, price: parsePrice(get(it, 'price'), topCurrency), outbound, inbound, cabinClass: s(it, 'cabin_class'),
      requiresSelfTransfer: typeof get(it, 'requires_self_transfer') === 'boolean' ? (get(it, 'requires_self_transfer') as boolean) : null, carriers });
  }
  return { offers, provider: { name: 'Ignav', url: 'https://ignav.com' }, query, fetchedAt, discarded };
}

export function normalizeBookingLinks(body: J, id: string): BookingLinksResponse {
  const opts = get(body, 'booking_options');
  if (!Array.isArray(opts)) throw new Error('missing booking_options[]');
  const links: BookingLink[] = [];
  for (const o of opts) {
    const ls = get(o, 'links');
    if (!Array.isArray(ls)) continue;
    for (const l of ls) {
      const url = s(l, 'url');
      // Only plain https links are passed to the browser.
      if (!url) continue;
      try { if (new URL(url).protocol !== 'https:') continue; } catch { continue; }
      links.push({ provider: s(l, 'provider_name') ?? 'Booking site', providerType: s(l, 'provider_type'), fareName: s(l, 'fare_name'), price: parsePrice(get(l, 'price')), url });
    }
  }
  return { id, links, fetchedAt: new Date().toISOString() };
}
