// Server-side price monitoring service (designed for Vercel Cron).
// It needs a shared AlertStore. FLYAWAY ships none (no database by design), so the cron endpoint reports
// "not configured" instead of pretending to run. Plug in a store (e.g. Upstash Redis / Vercel KV) to enable it.
import { applyCheck, isExpired, type AlertNotice, type PriceAlert } from '../../shared/alerts.ts';
import { normalizeFares, type FareQuery } from '../../shared/fares.ts';
import { FareError, ignav } from '../fares/ignav.ts';

export interface AlertStore {
  listActive(): Promise<PriceAlert[]>;
  save(alert: PriceAlert): Promise<void>;
  /** Must be idempotent on notice.dedupeKey (prevents duplicate notifications across runs). */
  enqueueNotice(alert: PriceAlert, notice: AlertNotice): Promise<void>;
}
export interface RunSummary { checked: number; triggered: number; errors: number; stoppedEarly: string | null; startedAt: string; finishedAt: string }

export async function runPriceMonitor(store: AlertStore, opts: { limit?: number; now?: Date; fetchImpl?: typeof fetch } = {}): Promise<RunSummary> {
  const now = opts.now ?? new Date(); const at = now.toISOString(); const today = at.slice(0, 10);
  const s: RunSummary = { checked: 0, triggered: 0, errors: 0, stoppedEarly: null, startedAt: at, finishedAt: at };
  for (const a of await store.listActive()) {
    if (a.status !== 'active' && a.status !== 'triggered') continue;
    if (isExpired(a, today)) { await store.save({ ...a, status: 'expired', updatedAt: at }); continue; }
    if (s.checked >= (opts.limit ?? 50)) { s.stoppedEarly = 'limit'; break; }
    s.checked++;
    const c = a.criteria;
    const q: FareQuery = { origin: c.origin, destination: c.destination, departureDate: c.departureDate, ...(c.returnDate ? { returnDate: c.returnDate } : {}), adults: c.adults, children: c.children, infantsInSeat: c.infantsInSeat, infantsOnLap: c.infantsOnLap, cabinClass: c.cabinClass, ...(c.maxStops !== undefined ? { maxStops: c.maxStops } : {}) };
    try {
      const offers = normalizeFares(await ignav.searchFares(q, opts.fetchImpl), q).offers;
      const r = applyCheck(a, { ok: true, offers }, at);
      await store.save(r.alert);
      if (r.notice) { s.triggered++; await store.enqueueNotice(r.alert, r.notice); }
    } catch (e) {
      s.errors++;
      const code = e instanceof FareError ? e.code : 'invalid_response';
      await store.save(applyCheck(a, { ok: false, error: code }, at).alert);
      if (code === 'rate_limited' || code === 'unauthorized' || code === 'billing' || code === 'not_configured') { s.stoppedEarly = code; break; }
    }
  }
  s.finishedAt = new Date().toISOString();
  return s;
}

/** Returns the configured store, or null. None is bundled — see README "Additional infrastructure". */
export function configuredAlertStore(): AlertStore | null { return null; }
