// Local recent-search history (per browser). Signed-in users also get server-side history in flight_searches.
export interface RecentSearch { from: string; to: string; date: string; trip: 'oneway' | 'return'; ret?: string; pax: number; cabin: string; at: number }
const KEY = 'flyaway.recent';
export function loadRecent(): RecentSearch[] {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '[]'); } catch { return []; }
}
export function pushRecent(s: Omit<RecentSearch, 'at'>) {
  try {
    const list = loadRecent().filter((r) => !(r.from === s.from && r.to === s.to && r.date === s.date));
    localStorage.setItem(KEY, JSON.stringify([{ ...s, at: Date.now() }, ...list].slice(0, 8)));
  } catch { /* storage unavailable */ }
}
export function clearRecent() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }
