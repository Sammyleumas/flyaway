// In-app monitoring: runs ONLY while FLYAWAY is open in this browser. Nothing here works when the app is closed.
import { applyCheck, isExpired, type AlertNotice, type PriceAlert } from '../../shared/alerts.ts';
import type { FareSearchResponse } from '../../shared/fares.ts';
import { FlyawayApiError } from './api';
import { searchFares } from './faresApi';
import { addNotification, fareSignature, loadAlerts, loadFares, loadReminders, loadUserPrefs, saveAlert, setReminderStatus, updateFare, type AppNotification, type SavedFare } from './userData';
import { money } from '../components/fares/fareUtils';

// ---------- browser notifications (opt-in) ----------
export type BrowserPermission = 'unsupported' | 'default' | 'granted' | 'denied';
export function browserPermission(): BrowserPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission as BrowserPermission;
}
/** Only ever called from an explicit user action (enabling the setting). */
export async function requestBrowserPermission(): Promise<BrowserPermission> {
  if (browserPermission() === 'unsupported') return 'unsupported';
  try { return (await Notification.requestPermission()) as BrowserPermission; } catch { return 'denied'; }
}
function deliver(n: AppNotification | null) {
  if (!n) return;
  const prefs = loadUserPrefs();
  if (prefs.notify.browser && browserPermission() === 'granted') {
    try { new Notification(n.title, { body: n.body, tag: n.dedupeKey, icon: '/flyaway-logo-192.png' }); } catch { /* some browsers require a service worker */ }
  }
}

const route = (a: PriceAlert) => `${a.criteria.origin} → ${a.criteria.destination}`;
function noticeToNotification(a: PriceAlert, n: AlertNotice) {
  const amt = money({ amount: n.amount, currency: n.currency, status: null });
  return n.kind === 'target_reached'
    ? { kind: 'target_reached' as const, title: `Target fare reached: ${route(a)}`, body: `A comparable fare of ${amt} was found for ${a.criteria.departureDate} (your target: ${money({ amount: a.targetPrice, currency: a.criteria.currency, status: null })}). Prices change quickly — confirm on the booking site.`, href: alertSearchHref(a), dedupeKey: n.dedupeKey }
    : { kind: 'price_dropped' as const, title: `Price dropped: ${route(a)}`, body: `Lowest comparable fare fell from ${money({ amount: n.previous!, currency: n.currency, status: null })} to ${amt}.`, href: alertSearchHref(a), dedupeKey: n.dedupeKey };
}
export function alertSearchHref(a: PriceAlert) {
  const c = a.criteria;
  const q = new URLSearchParams({ from: c.origin, to: c.destination, date: c.departureDate, trip: c.returnDate ? 'return' : 'oneway', pax: String(c.adults), cabin: c.cabinClass });
  if (c.returnDate) q.set('ret', c.returnDate);
  if (c.children) q.set('children', String(c.children));
  if (c.infantsInSeat) q.set('infSeat', String(c.infantsInSeat));
  if (c.infantsOnLap) q.set('infLap', String(c.infantsOnLap));
  return `/flights/results?${q}`;
}

type Search = (p: Parameters<typeof searchFares>[0], s: Parameters<typeof searchFares>[1]) => Promise<FareSearchResponse>;
const errCode = (e: unknown) => (e instanceof FlyawayApiError ? e.info.code : 'upstream_unavailable');

let running = false;
/**
 * Check active alerts that are due (lastCheckedAt older than the user's interval), sequentially, max `limit` per run.
 * Stops early on rate limiting or auth/config errors to protect the Ignav subscription.
 */
export async function runAlertChecks(opts: { force?: boolean; limit?: number; now?: Date; search?: Search; onlyId?: string } = {}) {
  if (running) return { checked: 0, skipped: 'busy' as const };
  running = true;
  const now = opts.now ?? new Date(); const nowIso = now.toISOString(); const today = nowIso.slice(0, 10);
  const search = opts.search ?? searchFares;
  const minGap = Math.max(15, loadUserPrefs().alertCheckMinutes) * 60_000;
  let checked = 0;
  try {
    for (const a of loadAlerts()) {
      if (opts.onlyId && a.id !== opts.onlyId) continue;
      if (a.status === 'expired') continue;
      if (isExpired(a, today)) { saveAlert({ ...a, status: 'expired', updatedAt: nowIso }); continue; }
      if (a.status === 'paused') continue;
      if (!opts.force && a.lastCheckedAt && now.getTime() - Date.parse(a.lastCheckedAt) < minGap) continue;
      if (checked >= (opts.limit ?? 5)) break;
      checked++;
      const c = a.criteria;
      let result;
      try {
        const r = await search({ origin: c.origin, destination: c.destination, date: c.departureDate, ret: c.returnDate, adults: c.adults, children: c.children, infantsInSeat: c.infantsInSeat, infantsOnLap: c.infantsOnLap, cabin: c.cabinClass, maxStops: c.maxStops }, 'alert-check');
        result = applyCheck(a, { ok: true, offers: r.offers }, nowIso);
      } catch (e) {
        const code = errCode(e);
        saveAlert(applyCheck(a, { ok: false, error: code }, nowIso).alert);
        if (['rate_limited', 'unauthorized', 'not_configured'].includes(code)) break;
        continue;
      }
      saveAlert(result.alert);
      if (result.notice && loadUserPrefs().notify.priceAlerts) deliver(addNotification(noticeToNotification(result.alert, result.notice)));
    }
  } finally { running = false; }
  return { checked };
}

/** Re-search a saved fare's original criteria and look for the same flights. Old fares are never treated as bookable. */
export async function checkSavedFare(f: SavedFare, search: Search = searchFares) {
  const c = f.search; const at = new Date().toISOString();
  try {
    const r = await search({ origin: c.origin, destination: c.destination, date: c.departureDate, ret: c.returnDate, adults: c.adults, children: c.children, infantsInSeat: c.infantsInSeat, infantsOnLap: c.infantsOnLap, cabin: c.cabinClass }, 'saved-check');
    const match = r.offers.find((o) => fareSignature(o) === fareSignature(f.offer));
    const lastCheck = match ? { at, price: match.price, status: 'available' as const } : { at, price: null, status: 'not_found' as const };
    updateFare(f.id, { lastCheck });
    const old = f.offer.price, now = match?.price;
    if (now && old && now.currency === old.currency && now.amount !== old.amount && loadUserPrefs().notify.savedFlights) {
      deliver(addNotification({ kind: 'saved_flight_updated', title: `Saved flight price changed: ${c.origin} → ${c.destination}`,
        body: `Saved at ${money(old)}, now ${money(now)} (${c.departureDate}).`, href: '/me/flights', dedupeKey: `${f.id}:price:${now.amount}` }));
    }
    return lastCheck;
  } catch (e) {
    const lastCheck = { at, price: null, status: 'error' as const, message: e instanceof FlyawayApiError ? e.info.error : "We couldn't connect to the fare service." };
    updateFare(f.id, { lastCheck });
    return lastCheck;
  }
}

/** Deliver due reminders. Reminders more than 6 h overdue (app was closed) are marked missed, not delivered late. */
export function runReminders(now = Date.now()) {
  const prefs = loadUserPrefs();
  for (const r of loadReminders()) {
    if (r.status !== 'scheduled') continue;
    const due = Date.parse(r.dueAt);
    if (now < due) continue;
    if (now - due > 6 * 3_600_000) { setReminderStatus(r.id, 'missed'); continue; }
    setReminderStatus(r.id, 'delivered');
    if (prefs.notify.reminders) deliver(addNotification({ kind: 'departure_reminder', title: `Departure in ${r.hoursBefore} hours: ${r.label}`,
      body: `${r.from} → ${r.to} departs ${r.departureLocal.replace('T', ' ')} local time (${r.timeZone}).`, href: '/me/flights', dedupeKey: `reminder:${r.id}` }));
  }
}

export const savedFares = loadFares;
