import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FareOffer, FareSearchResponse } from '../../shared/fares.ts';

class Mem { m = new Map<string, string>(); getItem(k: string) { return this.m.get(k) ?? null; } setItem(k: string, v: string) { this.m.set(k, v); } removeItem(k: string) { this.m.delete(k); } }
const notes: { title: string }[] = [];
beforeEach(() => {
  vi.resetModules(); notes.length = 0;
  (globalThis as Record<string, unknown>).localStorage = new Mem();
  (globalThis as Record<string, unknown>).window = Object.assign(new EventTarget(), {});
});
// Synthetic fixture offers (fictional carrier ZZ).
const offer = (id: string, amount: number, currency = 'NGN'): FareOffer => ({ id, price: { amount, currency, status: 'verified' }, bags: null, cabinClass: 'economy', requiresSelfTransfer: false, carriers: ['ZZ'], inbound: null,
  outbound: { durationMinutes: 395, stops: 0, segments: [{ carrier: 'ZZ', flightNumber: '9001', from: 'LOS', to: 'LHR', departureLocal: '2026-12-14T22:35', arrivalLocal: null, departureUtc: null, arrivalUtc: null, durationMinutes: null, aircraft: null }] } });
const resp = (offers: FareOffer[]) => ({ offers, provider: { name: 'Ignav', url: '' }, query: {} as never, fetchedAt: 't', discarded: 0 } as FareSearchResponse);
const crit = { origin: 'LOS', destination: 'LHR', departureDate: '2026-12-14', adults: 1, children: 0, infantsInSeat: 0, infantsOnLap: 0, cabinClass: 'economy' as const, currency: 'NGN' };
const NOW = new Date('2026-11-30T12:00:00Z');

describe('in-app monitor', () => {
  it('9+14. triggers once, sends source=alert-check, and does not re-notify', async () => {
    const d = await import('./userData'); const m = await import('./monitor');
    d.createAlert(crit, 800_000, null);
    const search = vi.fn(async () => resp([offer('a', 790_000)]));
    await m.runAlertChecks({ force: true, search, now: NOW });
    expect(search).toHaveBeenCalledWith(expect.objectContaining({ origin: 'LOS', destination: 'LHR', cabin: 'economy' }), 'alert-check');
    expect(d.loadAlerts()[0].status).toBe('triggered');
    await m.runAlertChecks({ force: true, search, now: NOW });
    expect(d.loadNotifications()).toHaveLength(1);
  });
  it('respects the check interval and skips paused alerts', async () => {
    const d = await import('./userData'); const m = await import('./monitor');
    d.createAlert(crit, 800_000, null); d.createAlert({ ...crit, destination: 'CDG' }, 1, null);
    d.setAlertStatus(d.loadAlerts().find((a) => a.criteria.destination === 'CDG')!.id, 'paused');
    const search = vi.fn(async () => resp([offer('a', 900_000)]));
    await m.runAlertChecks({ search, now: NOW });
    await m.runAlertChecks({ search, now: new Date(NOW.getTime() + 10 * 60_000) }); // within 60 min
    expect(search).toHaveBeenCalledTimes(1);
  });
  it('12. stops on rate limiting and records the error', async () => {
    const d = await import('./userData'); const m = await import('./monitor'); const { FlyawayApiError } = await import('./api');
    d.createAlert(crit, 1, null); d.createAlert({ ...crit, destination: 'CDG' }, 1, null);
    const search = vi.fn(async () => { throw new FlyawayApiError({ error: 'limited', code: 'rate_limited' }); });
    await m.runAlertChecks({ force: true, search, now: NOW });
    expect(search).toHaveBeenCalledTimes(1);
    expect(d.loadAlerts().some((a) => a.lastCheckError === 'rate_limited')).toBe(true);
  });
  it('expires alerts after the departure date without calling Ignav', async () => {
    const d = await import('./userData'); const m = await import('./monitor');
    d.createAlert({ ...crit, departureDate: '2026-11-01' }, 1, null);
    const search = vi.fn();
    await m.runAlertChecks({ force: true, search, now: NOW });
    expect(search).not.toHaveBeenCalled(); expect(d.loadAlerts()[0].status).toBe('expired');
  });
  it('saved fare re-check keeps the original price and records the new one separately', async () => {
    const d = await import('./userData'); const m = await import('./monitor');
    d.saveFare(offer('old', 900_000), crit, 't');
    const f = d.loadFares()[0];
    await m.checkSavedFare(f, vi.fn(async () => resp([offer('new', 850_000)])));
    const after = d.loadFares()[0];
    expect(after.offer.price!.amount).toBe(900_000);
    expect(after.lastCheck).toMatchObject({ status: 'available', price: { amount: 850_000 } });
    await m.checkSavedFare(after, vi.fn(async () => resp([])));
    expect(d.loadFares()[0].lastCheck!.status).toBe('not_found');
  });
  it('reminders: delivered when due, missed when far overdue', async () => {
    const d = await import('./userData'); const m = await import('./monitor');
    const base = { hoursBefore: 3 as const, label: 'ZZ9001', carrier: 'ZZ', flightNumber: '9001', from: 'LOS', to: 'LHR', timeZone: 'Africa/Lagos' };
    d.addReminder({ ...base, departureLocal: '2026-11-30T15:00', dueAt: '2026-11-30T11:00:00.000Z' });
    d.addReminder({ ...base, hoursBefore: 24, departureLocal: '2026-11-29T20:00', dueAt: '2026-11-28T19:00:00.000Z' });
    m.runReminders(NOW.getTime());
    expect(d.loadReminders().map((r) => r.status).sort()).toEqual(['delivered', 'missed']);
    expect(d.loadNotifications()).toHaveLength(1);
  });
  it('13. browser notifications: denied permission is reported, never bypassed', async () => {
    (globalThis.window as unknown as Record<string, unknown>).Notification = Object.assign(vi.fn(), { permission: 'denied', requestPermission: async () => 'denied' });
    (globalThis as Record<string, unknown>).Notification = (globalThis.window as unknown as Record<string, unknown>).Notification;
    const m = await import('./monitor');
    expect(m.browserPermission()).toBe('denied');
    expect(await m.requestBrowserPermission()).toBe('denied');
    const d = await import('./userData');
    d.saveUserPrefs({ ...d.DEFAULT_PREFS, notify: { ...d.DEFAULT_PREFS.notify, browser: true } });
    d.createAlert(crit, 800_000, null);
    await m.runAlertChecks({ force: true, search: vi.fn(async () => resp([offer('a', 1)])), now: NOW });
    expect((globalThis as unknown as { Notification: ReturnType<typeof vi.fn> }).Notification).not.toHaveBeenCalled();
    expect(d.loadNotifications()).toHaveLength(1); // in-app still recorded
  });
});
