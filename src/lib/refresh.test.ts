import { describe, expect, it } from 'vitest';
import { canRefresh, initialRefresh, refreshReducer, type RefreshState } from './refresh';

type S = RefreshState<string>;
const run = (...actions: Parameters<typeof refreshReducer<string>>[1][]) => actions.reduce<S>((s, a) => refreshReducer(s, a), initialRefresh<string>());
const at = new Date('2026-11-30T10:00:00Z').toISOString();

describe('manual refresh state', () => {
  it('load → success records the last successful update', () => {
    const s = run({ type: 'load' }, { type: 'success', data: 'v1', at, cooldownMs: 30_000 });
    expect(s).toMatchObject({ data: 'v1', phase: 'idle', lastSuccessAt: at });
  });
  it('blocks concurrent refreshes', () => {
    const s = run({ type: 'load' }, { type: 'success', data: 'v1', at, cooldownMs: 0 }, { type: 'refresh' });
    expect(s.phase).toBe('refreshing');
    expect(canRefresh(s)).toBe(false);
    expect(refreshReducer(s, { type: 'refresh' })).toBe(s); // second click is a no-op
  });
  it('preserves previous data when a refresh fails', () => {
    const s = run({ type: 'load' }, { type: 'success', data: 'v1', at, cooldownMs: 0 }, { type: 'refresh' },
      { type: 'failure', error: { error: 'x', code: 'timeout' }, cooldownMs: 0 });
    expect(s).toMatchObject({ data: 'v1', lastSuccessAt: at, phase: 'idle' });
    expect(s.refreshError?.code).toBe('timeout');
    expect(s.loadError).toBeNull();
  });
  it('initial-load failure has no data', () => {
    const s = run({ type: 'load' }, { type: 'failure', error: { error: 'x', code: 'not_found' }, cooldownMs: 0 });
    expect(s).toMatchObject({ data: null, phase: 'idle' });
    expect(s.loadError?.code).toBe('not_found');
  });
  it('enforces the cooldown, longer after a rate limit', () => {
    const s = run({ type: 'load' }, { type: 'success', data: 'v1', at, cooldownMs: 30_000 });
    expect(canRefresh(s, Date.parse(at) + 10_000)).toBe(false);
    expect(canRefresh(s, Date.parse(at) + 30_000)).toBe(true);
    const r = refreshReducer(refreshReducer(s, { type: 'refresh' }), { type: 'failure', error: { error: 'x', code: 'rate_limited' }, cooldownMs: 5_000 });
    expect(r.nextAllowedAt - Date.now()).toBeGreaterThan(55_000);
  });
});
