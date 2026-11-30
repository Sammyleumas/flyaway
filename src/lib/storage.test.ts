import { beforeEach, describe, expect, it } from 'vitest';
import { addAlert, isSaved, loadAlerts, loadSaved, pruneSaved, removeSaved, saveFlight } from './storage';

class MemStorage { m = new Map<string, string>(); getItem(k: string) { return this.m.get(k) ?? null; } setItem(k: string, v: string) { this.m.set(k, v); } removeItem(k: string) { this.m.delete(k); } }
beforeEach(() => { (globalThis as { localStorage: unknown }).localStorage = new MemStorage(); });

describe('local storage', () => {
  it('saves, dedupes and removes flights', () => {
    const f = { departureDate: '2026-11-30', carrier: 'XX', flightNumber: '1', from: 'LOS', to: 'LHR' };
    saveFlight(f); saveFlight(f);
    expect(loadSaved()).toHaveLength(1);
    expect(isSaved('2026-11-30', 'XX', '1')).toBe(true);
    removeSaved(loadSaved()[0].id);
    expect(loadSaved()).toHaveLength(0);
  });
  it('prunes stale flights', () => {
    saveFlight({ departureDate: '2026-01-01', carrier: 'XX', flightNumber: '2', from: 'LOS', to: 'LHR' });
    saveFlight({ departureDate: '2026-11-30', carrier: 'XX', flightNumber: '3', from: 'LOS', to: 'LHR' });
    pruneSaved('2026-11-30');
    expect(loadSaved().map((s) => s.flightNumber)).toEqual(['3']);
  });
  it('survives corrupt storage', () => {
    localStorage.setItem('flyaway.alerts.v1', '{nope');
    expect(loadAlerts()).toEqual([]);
    addAlert({ from: 'LOS', to: 'LHR' });
    expect(loadAlerts()).toHaveLength(1);
  });
});
