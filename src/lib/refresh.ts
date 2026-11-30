// State machine for loading + manually refreshing one flight.
// - Never runs two requests at once.
// - A failed refresh keeps the last good data and records the error separately.
// - Enforces a client-side cooldown between manual refreshes (protects the OAG subscription).
import type { ApiError } from '../../shared/flight.ts';

export interface RefreshState<T> {
  data: T | null;
  /** Error from the initial load (no data available). */
  loadError: ApiError | null;
  /** Error from the latest refresh (data, if any, is preserved). */
  refreshError: ApiError | null;
  phase: 'idle' | 'loading' | 'refreshing';
  /** Time of the latest *successful* retrieval (client clock, ISO). */
  lastSuccessAt: string | null;
  /** Earliest time another manual refresh is allowed (ms epoch). */
  nextAllowedAt: number;
}

export type RefreshAction<T> =
  | { type: 'load' }
  | { type: 'refresh' }
  | { type: 'success'; data: T; at: string; cooldownMs: number }
  | { type: 'failure'; error: ApiError; cooldownMs: number };

export const initialRefresh = <T,>(): RefreshState<T> => ({ data: null, loadError: null, refreshError: null, phase: 'idle', lastSuccessAt: null, nextAllowedAt: 0 });

export function refreshReducer<T>(s: RefreshState<T>, a: RefreshAction<T>): RefreshState<T> {
  switch (a.type) {
    case 'load': return { ...initialRefresh<T>(), phase: 'loading' };
    case 'refresh': return s.phase === 'idle' && s.data ? { ...s, phase: 'refreshing', refreshError: null } : s;
    case 'success': return { data: a.data, loadError: null, refreshError: null, phase: 'idle', lastSuccessAt: a.at, nextAllowedAt: Date.parse(a.at) + a.cooldownMs };
    case 'failure':
      return s.data
        ? { ...s, phase: 'idle', refreshError: a.error, nextAllowedAt: Date.now() + (a.error.code === 'rate_limited' ? Math.max(a.cooldownMs, 60_000) : a.cooldownMs) }
        : { ...s, phase: 'idle', loadError: a.error };
  }
}

export function canRefresh(s: RefreshState<unknown>, now = Date.now()) {
  return s.phase === 'idle' && !!s.data && now >= s.nextAllowedAt;
}

export function refreshCooldownMs(): number {
  const raw = Number(import.meta.env?.VITE_STATUS_REFRESH_COOLDOWN_SECONDS ?? 30);
  return Number.isFinite(raw) ? Math.min(Math.max(raw, 5), 600) * 1000 : 30_000;
}
