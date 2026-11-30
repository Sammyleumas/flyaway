// FLYAWAY local persistence (browser localStorage). Non-sensitive data only.
// Data stays on this device; there is no account sync. All reads tolerate missing/corrupt storage.

export interface SavedFlight {
  id: string; departureDate: string; key?: string; carrier: string; flightNumber: string;
  from: string; to: string; scheduledDeparture?: string; scheduledArrival?: string; savedAt: string;
}
export interface LocalAlert { id: string; from: string; to: string; date?: string; targetPrice?: number; currency: string; createdAt: string }
/** Non-sensitive search preferences only. */
export interface Prefs { homeAirport?: string; cabin?: string; lastFrom?: string; lastTo?: string; adults?: number; children?: number; infSeat?: number; infLap?: number }

function read<T>(k: string, fallback: T): T {
  try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
}
function write(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } }

const SAVED = 'flyaway.saved.v1', ALERTS = 'flyaway.alerts.v1', PREFS = 'flyaway.prefs.v1';
const uid = () => (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`);

export const loadSaved = () => read<SavedFlight[]>(SAVED, []);
export function saveFlight(f: Omit<SavedFlight, 'id' | 'savedAt'>): boolean {
  const list = loadSaved().filter((s) => !(s.departureDate === f.departureDate && s.carrier === f.carrier && s.flightNumber === f.flightNumber));
  return write(SAVED, [...list, { ...f, id: uid(), savedAt: new Date().toISOString() }].slice(-100));
}
export const isSaved = (date: string, carrier?: string, num?: string) =>
  loadSaved().some((s) => s.departureDate === date && s.carrier === carrier && s.flightNumber === num);
export const removeSaved = (id: string) => write(SAVED, loadSaved().filter((s) => s.id !== id));
/** Drop saved flights whose date is more than 7 days in the past — live data is not kept indefinitely. */
export function pruneSaved(today = new Date().toISOString().slice(0, 10)) {
  const cutoff = new Date(Date.parse(today) - 7 * 864e5).toISOString().slice(0, 10);
  write(SAVED, loadSaved().filter((s) => s.departureDate >= cutoff));
}

export const loadAlerts = () => read<LocalAlert[]>(ALERTS, []);
export const addAlert = (a: Omit<LocalAlert, 'id' | 'createdAt' | 'currency'>) =>
  write(ALERTS, [...loadAlerts(), { ...a, id: uid(), currency: 'USD', createdAt: new Date().toISOString() }].slice(-50));
export const removeAlert = (id: string) => write(ALERTS, loadAlerts().filter((a) => a.id !== id));

export const loadPrefs = () => read<Prefs>(PREFS, {});
export const savePrefs = (p: Prefs) => write(PREFS, p);
