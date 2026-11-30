import { describe, expect, it } from 'vitest';
import type { FareOffer } from '../../../shared/fares.ts';
import { applyFilters, emptyFilters, recommendScores, sortOffers } from './fareUtils';

// Synthetic offers (fictional carriers) for sorting/filtering logic only.
const mk = (id: string, amount: number | null, mins: number, stops: number, dep: string, carrier = 'ZZ'): FareOffer => ({
  id, price: amount == null ? null : { amount, currency: 'USD', status: 'verified' }, bags: null, cabinClass: 'economy', requiresSelfTransfer: false, carriers: [carrier], inbound: null,
  outbound: { durationMinutes: mins, stops, segments: Array.from({ length: stops + 1 }, () => ({ carrier, flightNumber: '1', from: 'LOS', to: 'LHR', departureLocal: `2026-12-14T${dep}`, arrivalLocal: '2026-12-15T05:00', departureUtc: null, arrivalUtc: null, durationMinutes: null, aircraft: null })) },
});
const A = mk('a', 500, 720, 1, '08:00', 'ZY'), B = mk('b', 650, 395, 0, '22:35'), C = mk('c', 480, 900, 2, '06:10', 'ZX'), D = mk('d', null, 400, 0, '13:00');

describe('fare sorting', () => {
  it('cheapest / fastest / earliest / latest', () => {
    expect(sortOffers([A, B, C, D], 'cheapest').map((o) => o.id)).toEqual(['c', 'a', 'b', 'd']);
    expect(sortOffers([A, B, C, D], 'fastest').map((o) => o.id)).toEqual(['b', 'd', 'a', 'c']);
    expect(sortOffers([A, B, C, D], 'earliest').map((o) => o.id)).toEqual(['c', 'a', 'd', 'b']);
    expect(sortOffers([A, B, C, D], 'latest').map((o) => o.id)).toEqual(['b', 'd', 'a', 'c']);
  });
  it('recommended balances price and duration and ranks price-less offers last', () => {
    const s = recommendScores([A, B, C, D]);
    expect(s.get('d')!).toBeGreaterThan(s.get('a')!);
    expect(sortOffers([A, B, C, D], 'recommended').at(-1)!.id).toBe('d');
  });
});

describe('fare filters', () => {
  it('direct vs connecting, airline, price cap, departure bucket', () => {
    expect(applyFilters([A, B, C], { ...emptyFilters(), stops: new Set(['0']) }).map((o) => o.id)).toEqual(['b']);
    expect(applyFilters([A, B, C], { ...emptyFilters(), stops: new Set(['1', '2']) }).map((o) => o.id)).toEqual(['a', 'c']);
    expect(applyFilters([A, B, C], { ...emptyFilters(), airlines: new Set(['ZX']) }).map((o) => o.id)).toEqual(['c']);
    expect(applyFilters([A, B, C, D], { ...emptyFilters(), maxPrice: 500 }).map((o) => o.id)).toEqual(['a', 'c']);
    expect(applyFilters([A, B, C], { ...emptyFilters(), dep: 'evening' }).map((o) => o.id)).toEqual(['b']);
  });
});
