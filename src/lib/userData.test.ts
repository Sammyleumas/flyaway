import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FareOffer } from '../../shared/fares.ts';

class Mem { m = new Map<string, string>(); getItem(k: string) { return this.m.get(k) ?? null; } setItem(k: string, v: string) { this.m.set(k, v); } removeItem(k: string) { this.m.delete(k); } }
beforeEach(() => {
  vi.resetModules();
  (globalThis as Record<string, unknown>).localStorage = new Mem();
  (globalThis as Record<string, unknown>).window = Object.assign(new EventTarget(), { localStorage: (globalThis as Record<string, unknown>).localStorage });
});
const load = () => import('./userData');
const offer: FareOffer = { id: 'demo000001', price: { amount: 642, currency: 'USD', status: 'verified' }, bags: null, cabinClass: 'economy', requiresSelfTransfer: false, carriers: ['ZZ'], inbound: null,
  outbound: { durationMinutes: 395, stops: 0, segments: [{ carrier: 'ZZ', flightNumber: '9001', from: 'LOS', to: 'LHR', departureLocal: '2026-12-14T22:35', arrivalLocal: '2026-12-15T05:10', departureUtc: null, arrivalUtc: null, durationMinutes: 395, aircraft: null }] } };
const crit = { origin: 'LOS', destination: 'LHR', departureDate: '2026-12-14', adults: 1, children: 0, infantsInSeat: 0, infantsOnLap: 0, cabinClass: 'economy' as const, currency: 'USD' };

describe('guest data store', () => {
  it('1+2+16. saves a fare (duplicate-safe), survives reload, removes it', async () => {
    let d = await load();
    expect(d.saveFare(offer, crit, 't')).toBe('saved');
    expect(d.saveFare({ ...offer, id: 'other-id' }, crit, 't')).toBe('duplicate'); // same flights/time
    vi.resetModules(); d = await load(); // simulate a page refresh
    expect(d.loadFares()).toHaveLength(1);
    d.removeFare(d.loadFares()[0].id);
    expect(d.loadFares()).toHaveLength(0);
  });
  it('3+4. saves a route and rebuilds the search URL', async () => {
    const d = await load();
    const s = { trip: 'return' as const, from: 'ABV', to: 'DXB', date: '2026-12-20', ret: '2027-01-05', adults: 2, children: 1, infSeat: 0, infLap: 1, cabin: 'business' };
    expect(d.saveSearch(s)).toBe('saved');
    expect(d.saveSearch(s)).toBe('duplicate');
    expect(d.searchToQuery(d.loadSearches()[0])).toBe('from=ABV&to=DXB&date=2026-12-20&trip=return&pax=2&cabin=business&ret=2027-01-05&children=1&infLap=1');
  });
  it('5–8. create, edit (re-arms), pause and delete an alert; duplicates refused', async () => {
    const d = await load();
    expect(d.createAlert({ ...crit, currency: 'NGN' }, 800_000, null)).toBe('saved');
    expect(d.createAlert({ ...crit, currency: 'NGN' }, 700_000, null)).toBe('duplicate');
    const id = d.loadAlerts()[0].id;
    d.saveAlert({ ...d.loadAlerts()[0], status: 'triggered', lastNotifiedAmount: 790_000 });
    d.editAlertTarget(id, 750_000);
    expect(d.loadAlerts()[0]).toMatchObject({ targetPrice: 750_000, status: 'active', lastNotifiedAmount: null });
    d.setAlertStatus(id, 'paused'); expect(d.loadAlerts()[0].status).toBe('paused');
    d.deleteAlert(id); expect(d.loadAlerts()).toHaveLength(0);
  });
  it('notifications de-duplicate and track read state', async () => {
    const d = await load();
    const n = { kind: 'target_reached' as const, title: 'T', body: 'B', dedupeKey: 'a1:target:790000' };
    expect(d.addNotification(n)).not.toBeNull();
    expect(d.addNotification(n)).toBeNull();
    d.addNotification({ ...n, dedupeKey: 'x' });
    d.markRead(d.loadNotifications()[0].id);
    expect(d.loadNotifications().filter((x) => !x.readAt)).toHaveLength(1);
    d.markAllRead(); expect(d.loadNotifications().every((x) => x.readAt)).toBe(true);
  });
  it('15. unavailable storage degrades to memory without throwing; corrupt data ignored', async () => {
    (globalThis as Record<string, unknown>).localStorage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } };
    const d = await load();
    expect(d.storageAvailable()).toBe(false);
    expect(d.saveFare(offer, crit, 't')).toBe('failed'); // reported honestly
    expect(d.loadFares()).toHaveLength(1);                // still usable this session (memory)
  });
  it('rejects data from another schema version', async () => {
    (globalThis as unknown as { localStorage: Mem }).localStorage.setItem('flyaway.v2.alerts', JSON.stringify({ v: 1, items: [{ id: 'x' }] }));
    (globalThis as unknown as { localStorage: Mem }).localStorage.setItem('flyaway.v2.savedFares', '{bad json');
    const d = await load();
    expect(d.loadAlerts()).toEqual([]);
    expect(d.loadFares()).toEqual([]);
  });
  it('clears all saved data', async () => {
    const d = await load();
    d.saveFare(offer, crit, 't'); d.saveUserPrefs({ ...d.DEFAULT_PREFS, currency: 'GBP' });
    d.clearAllUserData();
    expect(d.loadFares()).toEqual([]); expect(d.loadUserPrefs().currency).toBe('NGN');
  });
});
