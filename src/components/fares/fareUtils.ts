import type { FareLeg, FareOffer, FarePrice } from '../../../shared/fares.ts';
import type { AlertCriteria } from '../../../shared/alerts.ts';
import { legMinutes } from '../../../shared/fares.ts';

export function money(p: FarePrice | null): string | null {
  if (!p) return null;
  // Always the provider's currency — never converted or assumed.
  try { return p.currency ? new Intl.NumberFormat(undefined, { style: 'currency', currency: p.currency, maximumFractionDigits: 0 }).format(p.amount) : p.amount.toLocaleString(); }
  catch { return `${p.amount.toLocaleString()} ${p.currency ?? ''}`.trim(); }
}
/** Times are displayed exactly as supplied (airport-local). */
export const hm = (v: string | null) => v?.match(/T?(\d{2}:\d{2})/)?.[1] ?? '—';
export const ymd = (v: string | null) => v?.match(/^(\d{4}-\d{2}-\d{2})/)?.[1] ?? null;
export const hour = (v: string | null) => { const m = v?.match(/T(\d{2}):/); return m ? Number(m[1]) : null; };
export const totalMinutes = (o: FareOffer) => { const a = legMinutes(o.outbound); const b = o.inbound ? legMinutes(o.inbound) : 0; return a == null || b == null ? null : a + b; };
export const maxStops = (o: FareOffer) => Math.max(o.outbound.stops, o.inbound?.stops ?? 0);
export const dayPlus = (l: FareLeg) => { const a = ymd(l.segments[0].departureLocal), b = ymd(l.segments[l.segments.length - 1].arrivalLocal); return a && b ? Math.round((Date.parse(b) - Date.parse(a)) / 864e5) : 0; };

export type SortKey = 'recommended' | 'cheapest' | 'fastest' | 'earliest' | 'latest';
export const SORTS: [SortKey, string][] = [['recommended', 'Recommended'], ['cheapest', 'Cheapest'], ['fastest', 'Fastest'], ['earliest', 'Earliest departure'], ['latest', 'Latest departure']];

/**
 * "Recommended": a transparent value score over the returned offers only —
 * 60% price, 30% total duration, 10% stops, each normalised to the min/max of this result set.
 * Offers missing a price or duration are ranked after those with complete data.
 */
export function recommendScores(offers: FareOffer[]): Map<string, number> {
  const prices = offers.map((o) => o.price?.amount).filter((x): x is number => x != null);
  const durs = offers.map(totalMinutes).filter((x): x is number => x != null);
  const norm = (v: number, xs: number[]) => { const lo = Math.min(...xs), hi = Math.max(...xs); return hi === lo ? 0 : (v - lo) / (hi - lo); };
  const out = new Map<string, number>();
  for (const o of offers) {
    const p = o.price?.amount, d = totalMinutes(o);
    out.set(o.id, p == null || d == null ? 10 + (p ?? 0) / 1e9 : 0.6 * norm(p, prices) + 0.3 * norm(d, durs) + 0.1 * Math.min(maxStops(o), 3) / 3);
  }
  return out;
}

export function sortOffers(offers: FareOffer[], key: SortKey): FareOffer[] {
  const rec = key === 'recommended' ? recommendScores(offers) : null;
  const k = (o: FareOffer): number | string => {
    switch (key) {
      case 'recommended': return rec!.get(o.id)!;
      case 'cheapest': return o.price?.amount ?? Infinity;
      case 'fastest': return totalMinutes(o) ?? Infinity;
      case 'earliest': return o.outbound.segments[0].departureLocal ?? '~';
      case 'latest': return o.outbound.segments[0].departureLocal ?? '';
    }
  };
  const dir = key === 'latest' ? -1 : 1;
  return [...offers].sort((a, b) => { const x = k(a), y = k(b); return x < y ? -dir : x > y ? dir : (a.price?.amount ?? Infinity) - (b.price?.amount ?? Infinity); });
}

export type TimeBucket = 'any' | 'night' | 'morning' | 'afternoon' | 'evening';
export const BUCKETS: [TimeBucket, string, number, number][] = [['any', 'Any time', 0, 24], ['night', 'Night 00–06', 0, 6], ['morning', 'Morning 06–12', 6, 12], ['afternoon', 'Afternoon 12–18', 12, 18], ['evening', 'Evening 18–24', 18, 24]];
export const inBucket = (h: number | null, b: TimeBucket) => { if (b === 'any') return true; if (h == null) return false; const [, , lo, hi] = BUCKETS.find((x) => x[0] === b)!; return h >= lo && h < hi; };

export interface Filters { airlines: Set<string>; stops: Set<'0' | '1' | '2'>; maxPrice: number | null; dep: TimeBucket; arr: TimeBucket; cabin: string | null }
export const emptyFilters = (): Filters => ({ airlines: new Set(), stops: new Set(), maxPrice: null, dep: 'any', arr: 'any', cabin: null });

export function applyFilters(offers: FareOffer[], f: Filters): FareOffer[] {
  return offers.filter((o) => {
    if (f.airlines.size && !o.carriers.some((c) => f.airlines.has(c))) return false;
    const s = String(Math.min(o.outbound.stops, 2)) as '0' | '1' | '2';
    if (f.stops.size && !f.stops.has(s)) return false;
    if (f.maxPrice != null && (o.price == null || o.price.amount > f.maxPrice)) return false;
    if (!inBucket(hour(o.outbound.segments[0].departureLocal), f.dep)) return false;
    if (!inBucket(hour(o.outbound.segments[o.outbound.segments.length - 1].arrivalLocal), f.arr)) return false;
    if (f.cabin && o.cabinClass !== f.cabin) return false;
    return true;
  });
}

// Selected offer is handed to the details page via sessionStorage (no database). It's a snapshot; the
// details page re-confirms it with the provider before showing booking options.
const KEY = (id: string) => `flyaway.fare.${id}`;
export function stashOffer(o: FareOffer, fetchedAt: string, criteria?: AlertCriteria) { try { sessionStorage.setItem(KEY(o.id), JSON.stringify({ o, fetchedAt, criteria })); } catch { /* ignore */ } }
export function readOffer(id: string): { o: FareOffer; fetchedAt: string; criteria?: AlertCriteria } | null { try { const v = sessionStorage.getItem(KEY(id)); return v ? JSON.parse(v) : null; } catch { return null; } }

import type { FareParams } from '../../lib/faresApi';
/** Search criteria for a fare (used by saved flights and alerts). Currency is the offer's provider currency. */
export function criteriaFrom(p: FareParams, currency: string | null | undefined): AlertCriteria {
  return { origin: p.origin, destination: p.destination, departureDate: p.date, ...(p.ret ? { returnDate: p.ret } : {}), adults: p.adults, children: p.children ?? 0,
    infantsInSeat: p.infantsInSeat ?? 0, infantsOnLap: p.infantsOnLap ?? 0, cabinClass: p.cabin as AlertCriteria['cabinClass'], ...(p.maxStops !== undefined ? { maxStops: p.maxStops } : {}), currency: currency ?? 'USD' };
}
export function alertHref(c: AlertCriteria, observed?: FarePrice | null, offerId?: string) {
  const q = new URLSearchParams({ new: '1', from: c.origin, to: c.destination, date: c.departureDate, pax: String(c.adults), cabin: c.cabinClass });
  if (c.returnDate) q.set('ret', c.returnDate);
  if (c.children) q.set('children', String(c.children));
  if (c.infantsInSeat) q.set('infSeat', String(c.infantsInSeat));
  if (c.infantsOnLap) q.set('infLap', String(c.infantsOnLap));
  if (observed?.currency) { q.set('observed', String(observed.amount)); q.set('currency', observed.currency); }
  if (offerId) q.set('offer', offerId);
  return `/me/alerts?${q}`;
}
