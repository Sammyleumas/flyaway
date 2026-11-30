// FLYAWAY — price alert evaluation (pure; used by the in-app monitor and the server cron design).
// An alert only ever compares fares returned for its OWN saved search criteria, in its own currency.
import type { FareOffer, FareQuery } from './fares.ts';

export interface AlertCriteria {
  origin: string; destination: string; departureDate: string; returnDate?: string;
  adults: number; children: number; infantsInSeat: number; infantsOnLap: number;
  cabinClass: FareQuery['cabinClass']; maxStops?: 0 | 1 | 2;
  /** Currency the target is expressed in. Only fares in this currency are compared — never converted. */
  currency: string;
}
export type AlertStatus = 'active' | 'paused' | 'triggered' | 'expired';
export type CheckStatus = 'ok' | 'no_results' | 'no_comparable' | 'error';
export interface ObservedPrice { amount: number; currency: string; offerId: string; at: string }

export interface PriceAlert {
  id: string;
  criteria: AlertCriteria;
  targetPrice: number;
  /** Fare observed when the alert was created (provider value), if any. */
  baseline: ObservedPrice | null;
  status: AlertStatus;
  createdAt: string; updatedAt: string;
  lastCheckedAt: string | null;
  lastCheckStatus: CheckStatus | null;
  lastCheckError: string | null;
  lowestObserved: ObservedPrice | null;
  triggeredAt: string | null;
  /** Lowest price we have already notified about — prevents duplicate notifications. */
  lastNotifiedAmount: number | null;
}

export type Evaluation =
  | { result: 'below_target'; lowest: ObservedPrice }
  | { result: 'above_target'; lowest: ObservedPrice }
  | { result: 'no_comparable' };

/** Offers comparable with the alert: priced, same currency, within the stop limit, same cabin when reported. */
export function comparableOffers(c: AlertCriteria, offers: FareOffer[]): FareOffer[] {
  return offers.filter((o) =>
    o.price != null && o.price.amount > 0 && o.price.currency === c.currency &&
    (c.maxStops === undefined || (o.outbound.stops <= c.maxStops && (o.inbound?.stops ?? 0) <= c.maxStops)) &&
    (!o.cabinClass || o.cabinClass === c.cabinClass) &&
    (!!c.returnDate === !!o.inbound));
}

export function evaluateAlert(a: PriceAlert, offers: FareOffer[], at: string): Evaluation {
  const comp = comparableOffers(a.criteria, offers);
  if (!comp.length) return { result: 'no_comparable' };
  const best = comp.reduce((m, o) => (o.price!.amount < m.price!.amount ? o : m));
  const lowest = { amount: best.price!.amount, currency: best.price!.currency!, offerId: best.id, at };
  return lowest.amount <= a.targetPrice ? { result: 'below_target', lowest } : { result: 'above_target', lowest };
}

export interface AlertNotice { kind: 'target_reached' | 'price_dropped'; alertId: string; amount: number; currency: string; previous: number | null; dedupeKey: string }

/**
 * Apply a check outcome to an alert. Returns the updated alert and at most one notice.
 * - target_reached: first time the lowest comparable fare is ≤ target, and again only if it falls further.
 * - price_dropped: lowest comparable fare fell ≥ 2% below the previous lowest observation (above target).
 */
export function applyCheck(a: PriceAlert, outcome: { ok: true; offers: FareOffer[] } | { ok: false; error: string }, now: string): { alert: PriceAlert; notice: AlertNotice | null } {
  const base = { ...a, lastCheckedAt: now, updatedAt: now };
  if (!outcome.ok) return { alert: { ...base, lastCheckStatus: 'error', lastCheckError: outcome.error }, notice: null };
  if (!outcome.offers.length) return { alert: { ...base, lastCheckStatus: 'no_results', lastCheckError: null }, notice: null };
  const ev = evaluateAlert(a, outcome.offers, now);
  if (ev.result === 'no_comparable') return { alert: { ...base, lastCheckStatus: 'no_comparable', lastCheckError: null }, notice: null };
  const prev = a.lowestObserved?.amount ?? null;
  const next: PriceAlert = { ...base, lastCheckStatus: 'ok', lastCheckError: null, lowestObserved: ev.lowest };
  if (ev.result === 'below_target') {
    const already = a.lastNotifiedAmount != null && ev.lowest.amount >= a.lastNotifiedAmount;
    next.status = 'triggered';
    next.triggeredAt = a.triggeredAt ?? now;
    if (already) return { alert: next, notice: null };
    next.lastNotifiedAmount = ev.lowest.amount;
    return { alert: next, notice: { kind: 'target_reached', alertId: a.id, amount: ev.lowest.amount, currency: ev.lowest.currency, previous: prev, dedupeKey: `${a.id}:target:${ev.lowest.amount}` } };
  }
  if (prev != null && ev.lowest.amount <= prev * 0.98 && (a.lastNotifiedAmount == null || ev.lowest.amount < a.lastNotifiedAmount)) {
    next.lastNotifiedAmount = ev.lowest.amount;
    return { alert: next, notice: { kind: 'price_dropped', alertId: a.id, amount: ev.lowest.amount, currency: ev.lowest.currency, previous: prev, dedupeKey: `${a.id}:drop:${ev.lowest.amount}` } };
  }
  return { alert: next, notice: null };
}

/** Alerts whose departure date has passed are expired and never checked. */
export function isExpired(a: PriceAlert, today: string) { return a.criteria.departureDate < today; }

export function validateAlertInput(c: Partial<AlertCriteria>, target: unknown, today: string): string | null {
  if (!c.origin || !/^[A-Z]{3}$/.test(c.origin)) return 'Choose a departure airport';
  if (!c.destination || !/^[A-Z]{3}$/.test(c.destination)) return 'Choose a destination airport';
  if (c.origin === c.destination) return 'Airports must differ';
  if (!c.departureDate || c.departureDate < today) return 'Choose a future departure date';
  if (c.returnDate && c.returnDate < c.departureDate) return 'Return date cannot be before departure';
  if (!c.currency || !/^[A-Z]{3}$/.test(c.currency)) return 'Choose a currency';
  if (typeof target !== 'number' || !Number.isFinite(target) || target <= 0) return 'Enter a target price greater than zero';
  return null;
}
