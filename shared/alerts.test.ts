import { describe, expect, it } from 'vitest';
import { applyCheck, comparableOffers, isExpired, validateAlertInput, type PriceAlert } from './alerts.ts';
import type { FareOffer } from './fares.ts';
import { localToUtcMs } from './time.ts';

// Synthetic fares (fictional carriers) — logic tests only.
const offer = (id: string, amount: number, currency = 'NGN', stops = 0, cabin = 'economy'): FareOffer => ({ id, price: { amount, currency, status: 'verified' }, bags: null, cabinClass: cabin, requiresSelfTransfer: false, carriers: ['ZZ'], inbound: null,
  outbound: { durationMinutes: 400, stops, segments: [{ carrier: 'ZZ', flightNumber: '1', from: 'LOS', to: 'LHR', departureLocal: null, arrivalLocal: null, departureUtc: null, arrivalUtc: null, durationMinutes: null, aircraft: null }] } });
const alert = (o: Partial<PriceAlert> = {}): PriceAlert => ({ id: 'a1', criteria: { origin: 'LOS', destination: 'LHR', departureDate: '2026-12-14', adults: 1, children: 0, infantsInSeat: 0, infantsOnLap: 0, cabinClass: 'economy', currency: 'NGN' },
  targetPrice: 800_000, baseline: null, status: 'active', createdAt: 't', updatedAt: 't', lastCheckedAt: null, lastCheckStatus: null, lastCheckError: null, lowestObserved: null, triggeredAt: null, lastNotifiedAmount: null, ...o });
const T = '2026-11-30T12:00:00Z';

describe('price alerts', () => {
  it('9. price at/below target → triggered + one target_reached notice', () => {
    const r = applyCheck(alert(), { ok: true, offers: [offer('x', 950_000), offer('y', 790_000)] }, T);
    expect(r.alert.status).toBe('triggered');
    expect(r.notice).toMatchObject({ kind: 'target_reached', amount: 790_000, currency: 'NGN' });
  });
  it('10. price above target → stays active, no notice', () => {
    const r = applyCheck(alert(), { ok: true, offers: [offer('x', 950_000)] }, T);
    expect(r.alert).toMatchObject({ status: 'active', lastCheckStatus: 'ok', lowestObserved: { amount: 950_000 } });
    expect(r.notice).toBeNull();
  });
  it('14. duplicate notifications are prevented; a further drop notifies again', () => {
    const first = applyCheck(alert(), { ok: true, offers: [offer('y', 790_000)] }, T).alert;
    expect(applyCheck(first, { ok: true, offers: [offer('y', 790_000)] }, T).notice).toBeNull();
    expect(applyCheck(first, { ok: true, offers: [offer('z', 760_000)] }, T).notice?.amount).toBe(760_000);
  });
  it('price_dropped above target only for a ≥2% fall', () => {
    const a = alert({ lowestObserved: { amount: 1_000_000, currency: 'NGN', offerId: 'p', at: T } });
    expect(applyCheck(a, { ok: true, offers: [offer('x', 990_000)] }, T).notice).toBeNull();
    expect(applyCheck(a, { ok: true, offers: [offer('x', 950_000)] }, T).notice).toMatchObject({ kind: 'price_dropped', previous: 1_000_000 });
  });
  it('11. no results / no comparable fares never trigger', () => {
    expect(applyCheck(alert(), { ok: true, offers: [] }, T).alert.lastCheckStatus).toBe('no_results');
    const r = applyCheck(alert(), { ok: true, offers: [offer('usd', 100, 'USD'), offer('biz', 1, 'NGN', 0, 'business')] }, T);
    expect(r.alert.lastCheckStatus).toBe('no_comparable');
    expect(r.notice).toBeNull();
  });
  it('12. provider failure records the error and keeps status', () => {
    const r = applyCheck(alert(), { ok: false, error: 'rate_limited' }, T);
    expect(r.alert).toMatchObject({ status: 'active', lastCheckStatus: 'error', lastCheckError: 'rate_limited' });
  });
  it('comparability respects stops and trip type', () => {
    const c = { ...alert().criteria, maxStops: 0 as const };
    expect(comparableOffers(c, [offer('a', 1, 'NGN', 1), offer('b', 2)]).map((o) => o.id)).toEqual(['b']);
    expect(comparableOffers({ ...c, returnDate: '2026-12-20' }, [offer('b', 2)])).toEqual([]);
  });
  it('expiry and validation', () => {
    expect(isExpired(alert(), '2026-12-15')).toBe(true);
    expect(validateAlertInput(alert().criteria, 800_000, '2026-11-30')).toBeNull();
    expect(validateAlertInput(alert().criteria, -1, '2026-11-30')).toMatch(/target/);
    expect(validateAlertInput({ ...alert().criteria, destination: 'LOS' }, 1, '2026-11-30')).toMatch(/differ/);
  });
});

describe('local → UTC (reminders)', () => {
  it('uses IANA zones, including DST', () => {
    expect(new Date(localToUtcMs('2026-12-14T22:35', 'Africa/Lagos')!).toISOString()).toBe('2026-12-14T21:35:00.000Z');
    expect(new Date(localToUtcMs('2026-07-01T09:00', 'Europe/London')!).toISOString()).toBe('2026-07-01T08:00:00.000Z');
    expect(new Date(localToUtcMs('2026-12-01T09:00', 'Europe/London')!).toISOString()).toBe('2026-12-01T09:00:00.000Z');
    expect(localToUtcMs('2026-12-01T09:00', 'Bad/Zone')).toBeNull();
  });
});
