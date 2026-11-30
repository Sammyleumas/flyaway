// FLYAWAY guest data (browser localStorage, this device only). Versioned, validated, duplicate-safe.
// Never stores passwords, tokens, API keys or payment data.
import { useSyncExternalStore } from 'react';
import type { FareOffer, FarePrice } from '../../shared/fares.ts';
import type { AlertCriteria, PriceAlert } from '../../shared/alerts.ts';

export const SCHEMA = 2;
const NS = 'flyaway.v2.';
const EVT = 'flyaway:data';

// ---------- safe storage ----------
let memoryFallback: Record<string, string> | null = null;
export function storageAvailable(): boolean {
  try { const k = '__fa_test__'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return true; } catch { return false; }
}
function rawGet(k: string): string | null {
  try { return localStorage.getItem(k); } catch { return memoryFallback?.[k] ?? null; }
}
function rawSet(k: string, v: string): boolean {
  try { localStorage.setItem(k, v); return true; }
  catch { memoryFallback = { ...(memoryFallback ?? {}), [k]: v }; return false; }
}
function rawDel(k: string) { try { localStorage.removeItem(k); } catch { if (memoryFallback) delete memoryFallback[k]; } }

interface Envelope<T> { v: number; items: T[] }
function readList<T>(name: string, valid: (x: unknown) => x is T): T[] {
  const raw = rawGet(NS + name);
  if (!raw) return [];
  try {
    const env = JSON.parse(raw) as Envelope<unknown>;
    if (!env || env.v !== SCHEMA || !Array.isArray(env.items)) return [];
    return env.items.filter(valid);
  } catch { return []; }
}
const cache = new Map<string, unknown[]>();
function writeList<T>(name: string, items: T[]): boolean {
  cache.delete(name);
  const ok = rawSet(NS + name, JSON.stringify({ v: SCHEMA, items } satisfies Envelope<T>));
  try { window.dispatchEvent(new CustomEvent(EVT, { detail: name })); } catch { /* non-browser */ }
  return ok;
}
const uid = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`);
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object';
const str = (x: unknown) => typeof x === 'string';

// ---------- React binding (re-render on change, incl. other tabs) ----------
function subscribe(cb: () => void) {
  const h = () => { cache.clear(); cb(); };
  window.addEventListener(EVT, h); window.addEventListener('storage', h);
  return () => { window.removeEventListener(EVT, h); window.removeEventListener('storage', h); };
}
function useList<T>(name: string, read: () => T[]): T[] {
  return useSyncExternalStore(subscribe, () => { if (!cache.has(name)) cache.set(name, read()); return cache.get(name) as T[]; }, () => []);
}

// ---------- saved fares (Ignav offers) ----------
export interface SavedFare {
  id: string; offerId: string; savedAt: string; quotedAt: string;
  offer: FareOffer;
  /** Search that produced the offer — used for "check availability" and "search similar". */
  search: AlertCriteria;
  bookingProvider: string | null;
  lastCheck: { at: string; price: FarePrice | null; status: 'available' | 'not_found' | 'error'; message?: string } | null;
}
const validFare = (x: unknown): x is SavedFare => isObj(x) && str(x.id) && str(x.offerId) && isObj(x.offer) && isObj(x.search);
export const loadFares = () => readList('savedFares', validFare);
export const useSavedFares = () => useList('savedFares', loadFares);
export const fareSignature = (o: FareOffer) => [...o.outbound.segments, ...(o.inbound?.segments ?? [])].map((s) => `${s.carrier}${s.flightNumber}@${s.departureLocal}`).join('|');
export function saveFare(offer: FareOffer, search: AlertCriteria, quotedAt: string, bookingProvider: string | null = null): 'saved' | 'duplicate' | 'failed' {
  const list = loadFares();
  if (list.some((f) => f.offerId === offer.id || fareSignature(f.offer) === fareSignature(offer))) return 'duplicate';
  return writeList('savedFares', [{ id: uid(), offerId: offer.id, savedAt: new Date().toISOString(), quotedAt, offer, search, bookingProvider, lastCheck: null }, ...list].slice(0, 100)) ? 'saved' : 'failed';
}
export const isFareSaved = (o: FareOffer) => loadFares().some((f) => f.offerId === o.id || fareSignature(f.offer) === fareSignature(o));
export const removeFare = (id: string) => writeList('savedFares', loadFares().filter((f) => f.id !== id));
export const updateFare = (id: string, patch: Partial<SavedFare>) => writeList('savedFares', loadFares().map((f) => (f.id === id ? { ...f, ...patch } : f)));

// ---------- saved searches ----------
export interface SavedSearch {
  id: string; createdAt: string; trip: 'oneway' | 'return';
  from: string; to: string; date: string; ret?: string;
  adults: number; children: number; infSeat: number; infLap: number; cabin: string;
}
const validSearch = (x: unknown): x is SavedSearch => isObj(x) && str(x.id) && str(x.from) && str(x.to) && typeof x.adults === 'number';
export const loadSearches = () => readList('savedSearches', validSearch);
export const useSavedSearches = () => useList('savedSearches', loadSearches);
const searchKey = (s: Omit<SavedSearch, 'id' | 'createdAt'>) => [s.trip, s.from, s.to, s.date, s.ret ?? '', s.adults, s.children, s.infSeat, s.infLap, s.cabin].join('|');
export function saveSearch(s: Omit<SavedSearch, 'id' | 'createdAt'>): 'saved' | 'duplicate' | 'failed' {
  const list = loadSearches();
  if (list.some((x) => searchKey(x) === searchKey(s))) return 'duplicate';
  return writeList('savedSearches', [{ ...s, id: uid(), createdAt: new Date().toISOString() }, ...list].slice(0, 50)) ? 'saved' : 'failed';
}
export const removeSearch = (id: string) => writeList('savedSearches', loadSearches().filter((s) => s.id !== id));
export function searchToQuery(s: SavedSearch): string {
  const q = new URLSearchParams({ from: s.from, to: s.to, date: s.date, trip: s.trip, pax: String(s.adults), cabin: s.cabin });
  if (s.trip === 'return' && s.ret) q.set('ret', s.ret);
  if (s.children) q.set('children', String(s.children));
  if (s.infSeat) q.set('infSeat', String(s.infSeat));
  if (s.infLap) q.set('infLap', String(s.infLap));
  return q.toString();
}

// ---------- price alerts ----------
const validAlert = (x: unknown): x is PriceAlert => isObj(x) && str(x.id) && isObj(x.criteria) && typeof x.targetPrice === 'number' && str(x.status);
export const loadAlerts = () => readList('alerts', validAlert);
export const useAlerts = () => useList('alerts', loadAlerts);
const critKey = (c: AlertCriteria) => [c.origin, c.destination, c.departureDate, c.returnDate ?? '', c.adults, c.children, c.infantsInSeat, c.infantsOnLap, c.cabinClass, c.maxStops ?? '', c.currency].join('|');
export function createAlert(criteria: AlertCriteria, targetPrice: number, baseline: PriceAlert['baseline']): 'saved' | 'duplicate' | 'failed' {
  const list = loadAlerts();
  if (list.some((a) => a.status !== 'expired' && critKey(a.criteria) === critKey(criteria))) return 'duplicate';
  const now = new Date().toISOString();
  return writeList('alerts', [{ id: uid(), criteria, targetPrice, baseline, status: 'active', createdAt: now, updatedAt: now, lastCheckedAt: null, lastCheckStatus: null, lastCheckError: null, lowestObserved: baseline, triggeredAt: null, lastNotifiedAmount: null } satisfies PriceAlert, ...list].slice(0, 30)) ? 'saved' : 'failed';
}
export const saveAlert = (a: PriceAlert) => writeList('alerts', loadAlerts().map((x) => (x.id === a.id ? a : x)));
export function editAlertTarget(id: string, target: number) {
  // A new target re-arms the alert: previous notifications no longer suppress a qualifying fare.
  return writeList('alerts', loadAlerts().map((a) => (a.id === id ? { ...a, targetPrice: target, status: a.status === 'paused' ? 'paused' : 'active', triggeredAt: null, lastNotifiedAmount: null, updatedAt: new Date().toISOString() } : a)));
}
export const setAlertStatus = (id: string, status: 'active' | 'paused') =>
  writeList('alerts', loadAlerts().map((a) => (a.id === id ? { ...a, status, updatedAt: new Date().toISOString() } : a)));
export const deleteAlert = (id: string) => writeList('alerts', loadAlerts().filter((a) => a.id !== id));

// ---------- notifications ----------
export type NotificationKind = 'target_reached' | 'price_dropped' | 'saved_flight_updated' | 'departure_reminder' | 'flight_status';
export interface AppNotification { id: string; kind: NotificationKind; title: string; body: string; href?: string; createdAt: string; readAt: string | null; dedupeKey: string }
const validNote = (x: unknown): x is AppNotification => isObj(x) && str(x.id) && str(x.kind) && str(x.title) && str(x.dedupeKey);
export const loadNotifications = () => readList('notifications', validNote);
export const useNotifications = () => useList('notifications', loadNotifications);
/** Adds a notification unless one with the same dedupeKey exists. Returns the new notification or null. */
export function addNotification(n: Omit<AppNotification, 'id' | 'createdAt' | 'readAt'>): AppNotification | null {
  const list = loadNotifications();
  if (list.some((x) => x.dedupeKey === n.dedupeKey)) return null;
  const item: AppNotification = { ...n, id: uid(), createdAt: new Date().toISOString(), readAt: null };
  writeList('notifications', [item, ...list].slice(0, 200));
  return item;
}
export const markRead = (id: string) => writeList('notifications', loadNotifications().map((n) => (n.id === id && !n.readAt ? { ...n, readAt: new Date().toISOString() } : n)));
export const markAllRead = () => { const now = new Date().toISOString(); return writeList('notifications', loadNotifications().map((n) => (n.readAt ? n : { ...n, readAt: now }))); };
export const deleteNotification = (id: string) => writeList('notifications', loadNotifications().filter((n) => n.id !== id));

// ---------- reminders ----------
export interface Reminder {
  id: string; createdAt: string; hoursBefore: 24 | 12 | 3;
  label: string; carrier: string | null; flightNumber: string | null; from: string; to: string;
  departureLocal: string; timeZone: string;
  /** UTC instant the reminder is due (computed from local time + airport IANA zone). */
  dueAt: string; status: 'scheduled' | 'delivered' | 'missed';
}
const validReminder = (x: unknown): x is Reminder => isObj(x) && str(x.id) && str(x.dueAt) && str(x.departureLocal);
export const loadReminders = () => readList('reminders', validReminder);
export const useReminders = () => useList('reminders', loadReminders);
export function addReminder(r: Omit<Reminder, 'id' | 'createdAt' | 'status'>): 'saved' | 'duplicate' | 'failed' {
  const list = loadReminders();
  if (list.some((x) => x.departureLocal === r.departureLocal && x.flightNumber === r.flightNumber && x.hoursBefore === r.hoursBefore)) return 'duplicate';
  return writeList('reminders', [...list, { ...r, id: uid(), createdAt: new Date().toISOString(), status: 'scheduled' as const }].sort((a, b) => a.dueAt.localeCompare(b.dueAt))) ? 'saved' : 'failed';
}
export const setReminderStatus = (id: string, status: Reminder['status']) => writeList('reminders', loadReminders().map((r) => (r.id === id ? { ...r, status } : r)));
export const deleteReminder = (id: string) => writeList('reminders', loadReminders().filter((r) => r.id !== id));

// ---------- preferences ----------
export interface UserPrefs {
  displayName: string;
  currency: string;        // preferred display currency (no conversion without a verified FX provider)
  cabin: string; homeAirport: string;
  notify: { inApp: boolean; browser: boolean; priceAlerts: boolean; reminders: boolean; savedFlights: boolean };
  alertCheckMinutes: number;
}
export const DEFAULT_PREFS: UserPrefs = { displayName: '', currency: 'NGN', cabin: 'economy', homeAirport: '', notify: { inApp: true, browser: false, priceAlerts: true, reminders: true, savedFlights: true }, alertCheckMinutes: 60 };
export function loadUserPrefs(): UserPrefs {
  const raw = rawGet(NS + 'prefs');
  try {
    const p = raw ? (JSON.parse(raw) as { v: number; value: Partial<UserPrefs> }) : null;
    if (!p || p.v !== SCHEMA || !isObj(p.value)) return DEFAULT_PREFS;
    return { ...DEFAULT_PREFS, ...p.value, notify: { ...DEFAULT_PREFS.notify, ...(p.value.notify ?? {}) } };
  } catch { return DEFAULT_PREFS; }
}
let prefsCache: UserPrefs | null = null;
export function saveUserPrefs(p: UserPrefs) {
  prefsCache = null;
  const ok = rawSet(NS + 'prefs', JSON.stringify({ v: SCHEMA, value: p }));
  try { window.dispatchEvent(new CustomEvent(EVT, { detail: 'prefs' })); } catch { /* */ }
  return ok;
}
export const useUserPrefs = () => useSyncExternalStore((cb) => subscribe(() => { prefsCache = null; cb(); }), () => (prefsCache ??= loadUserPrefs()), () => DEFAULT_PREFS);

// ---------- maintenance ----------
export const COLLECTIONS = ['savedFares', 'savedSearches', 'alerts', 'notifications', 'reminders', 'prefs'] as const;
export function clearAllUserData() {
  for (const c of COLLECTIONS) rawDel(NS + c);
  for (const legacy of ['flyaway.saved.v1', 'flyaway.alerts.v1', 'flyaway.prefs.v1', 'flyaway.recent']) rawDel(legacy);
  cache.clear(); prefsCache = null;
  try { window.dispatchEvent(new CustomEvent(EVT, { detail: '*' })); } catch { /* */ }
}
export function exportUserData(): string {
  const out: Record<string, unknown> = { schema: SCHEMA, exportedAt: new Date().toISOString() };
  for (const c of COLLECTIONS) { try { out[c] = JSON.parse(rawGet(NS + c) ?? 'null'); } catch { out[c] = null; } }
  return JSON.stringify(out, null, 2);
}

/** One-time migration of v1 "watched routes" into saved searches. */
export function migrateV1() {
  if (rawGet(NS + 'migrated')) return;
  try {
    const old = JSON.parse(rawGet('flyaway.alerts.v1') ?? '[]') as { from?: string; to?: string; date?: string }[];
    for (const w of Array.isArray(old) ? old : []) if (w?.from && w?.to && w?.date) saveSearch({ trip: 'oneway', from: w.from, to: w.to, date: w.date, adults: 1, children: 0, infSeat: 0, infLap: 0, cabin: 'economy' });
    rawDel('flyaway.alerts.v1');
  } catch { /* ignore malformed legacy data */ }
  rawSet(NS + 'migrated', '1');
}
