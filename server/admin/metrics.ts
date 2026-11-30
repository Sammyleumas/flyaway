import type { ApiEvent, Provider } from '../telemetry.ts';

export type Range = 'today' | '7d' | '30d' | '90d';
export function rangeStart(r: Range, now: number): number {
  if (r === 'today') { const d = new Date(now); d.setUTCHours(0, 0, 0, 0); return d.getTime(); }
  return now - ({ '7d': 7, '30d': 30, '90d': 90 }[r]) * 864e5;
}
const day = (ts: number) => new Date(ts).toISOString().slice(0, 10);
const top = (xs: (string | undefined)[], n = 8) => {
  const m = new Map<string, number>();
  for (const x of xs) if (x) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([key, count]) => ({ key, count }));
};
const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
const pct = (xs: number[], p: number) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };

export const PROVIDERS: { id: Provider; name: string; usedFor: string }[] = [
  { id: 'ignav', name: 'Ignav Flight API', usedFor: 'Fare search (one-way & return), price details, booking links, airport search' },
  { id: 'opensky', name: 'OpenSky Network', usedFor: 'Aircraft positions, flight-number tracking, track history, map updates' },
  { id: 'oag', name: 'OAG Flight Info API', usedFor: 'Schedules, flight details and operational status' },
];

export type HealthStatus = 'operational' | 'degraded' | 'unavailable' | 'not_configured' | 'unknown';
const NETWORK = new Set(['upstream_unavailable', 'timeout', 'unauthorized', 'not_configured', 'upstream_error']);

export function providerConfigured(p: Provider): boolean | 'anonymous' {
  if (p === 'oag') return !!process.env.OAG_API_KEY;
  if (p === 'ignav') return !!process.env.IGNAV_API_KEY;
  if (p === 'opensky') return process.env.OPENSKY_CLIENT_ID && process.env.OPENSKY_CLIENT_SECRET ? true : 'anonymous';
  return true;
}

/** Upstream-facing events only: cache hits and input-validation rejections say nothing about provider health. */
const upstream = (e: ApiEvent) => e.cache !== 'HIT' && e.errorCategory !== 'bad_request';
/** "Not found" (aircraft not broadcasting, fare expired) is a valid provider answer, not a provider failure. */
const healthy = (e: ApiEvent) => e.ok || e.errorCategory === 'not_found';

export function providerHealth(all: readonly ApiEvent[], p: Provider, now: number) {
  const evs = all.filter((e) => e.provider === p && upstream(e));
  const ok = evs.filter(healthy), bad = evs.filter((e) => !healthy(e));
  const recent = evs.slice(-20);
  const recentErr = recent.filter((e) => !healthy(e)).length;
  const configured = providerConfigured(p);
  let status: HealthStatus;
  if (configured === false) status = 'not_configured';
  else if (!evs.length) status = 'unknown';
  else if (recent.slice(-5).every((e) => !healthy(e) && NETWORK.has(e.errorCategory ?? ''))) status = 'unavailable';
  else if (recentErr / recent.length > 0.2 || (avg(ok.slice(-20).map((e) => e.durationMs)) ?? 0) > 5000) status = 'degraded';
  else status = 'operational';
  const lastOk = ok.at(-1), lastBad = bad.at(-1);
  // Hourly availability for the last 24 h (only hours with requests are reported).
  const hours: { hour: string; requests: number; successRate: number }[] = [];
  for (let i = 23; i >= 0; i--) {
    const start = now - (i + 1) * 3_600_000, end = now - i * 3_600_000;
    const hEv = evs.filter((e) => e.ts >= start && e.ts < end);
    if (hEv.length) hours.push({ hour: new Date(end).toISOString().slice(0, 13) + ':00Z', requests: hEv.length, successRate: hEv.filter(healthy).length / hEv.length });
  }
  return {
    provider: p, status, configured,
    requests: evs.length, successes: ok.length, errors: bad.length,
    avgResponseMs: avg(ok.map((e) => e.durationMs)), p95ResponseMs: pct(ok.map((e) => e.durationMs), 0.95),
    lastSuccessAt: lastOk ? new Date(lastOk.ts).toISOString() : null,
    lastFailureAt: lastBad ? new Date(lastBad.ts).toISOString() : null,
    latestErrorCategory: lastBad?.errorCategory ?? null,
    availability: hours,
  };
}

export function aggregate(all: readonly ApiEvent[], range: Range, now: number) {
  const from = rangeStart(range, now);
  const ev = all.filter((e) => e.ts >= from);
  const userSearches = ev.filter((e) => (e.kind === 'fare-search' || e.kind === 'flight-search') && e.source === 'user');
  const today0 = rangeStart('today', now);
  const days: { day: string; searches: number; ok: number; failed: number; avgMs: number | null }[] = [];
  const nDays = range === 'today' ? 1 : range === '7d' ? 7 : range === '30d' ? 30 : 90;
  for (let i = nDays - 1; i >= 0; i--) {
    const d = day(now - i * 864e5);
    const dEv = ev.filter((e) => day(e.ts) === d && e.kind !== 'frontend-error');
    const dS = userSearches.filter((e) => day(e.ts) === d);
    days.push({ day: d, searches: dS.length, ok: dEv.filter((e) => e.ok).length, failed: dEv.filter((e) => !e.ok).length, avgMs: avg(dEv.filter((e) => e.ok && e.cache !== 'HIT').map((e) => e.durationMs)) });
  }
  const fares = ev.filter((e) => e.kind === 'fare-search' && e.source === 'user');
  const tracking = ev.filter((e) => e.kind === 'tracking');
  const monitor = ev.filter((e) => e.source === 'alert-check' || e.source === 'saved-check');
  // Rankings use valid searches only (requests rejected as invalid are excluded).
  const valid = userSearches.filter((e) => e.errorCategory !== 'bad_request');
  const routes = valid.filter((e) => e.search?.origin && e.search?.destination).map((e) => `${e.search!.origin} → ${e.search!.destination}`);
  return {
    range, from: new Date(from).toISOString(), to: new Date(now).toISOString(),
    totals: {
      searches: userSearches.length,
      searchesToday: userSearches.filter((e) => e.ts >= today0).length,
      searchesWeek: userSearches.filter((e) => e.ts >= now - 7 * 864e5).length,
      searchesMonth: userSearches.filter((e) => e.ts >= now - 30 * 864e5).length,
      successful: userSearches.filter((e) => e.ok).length, failed: userSearches.filter((e) => !e.ok).length,
      requests: ev.filter((e) => e.kind !== 'frontend-error').length,
    },
    series: days,
    topRoutes: top(routes), topOrigins: top(valid.map((e) => e.search?.origin)), topDestinations: top(valid.map((e) => e.search?.destination)),
    topAirlines: top(ev.filter((e) => e.search?.carrier).map((e) => e.search!.carrier)),
    topTravelDates: top(valid.map((e) => e.search?.date)),
    fareActivity: { searches: fares.length, successful: fares.filter((e) => e.ok && (e.results ?? 0) > 0).length, empty: fares.filter((e) => e.ok && e.results === 0).length, providerErrors: fares.filter((e) => !e.ok && e.errorCategory !== 'bad_request').length, invalid: fares.filter((e) => e.errorCategory === 'bad_request').length },
    trackingActivity: { requests: tracking.length, successful: tracking.filter((e) => e.ok).length, unavailable: tracking.filter((e) => e.status === 404).length, failed: tracking.filter((e) => !e.ok && e.status !== 404).length, stalePositions: tracking.reduce((s, e) => s + (e.stale ?? 0), 0), demo: tracking.filter((e) => e.provider === 'demo').length },
    alertMonitoring: { requests: monitor.length, successful: monitor.filter((e) => e.ok).length, failed: monitor.filter((e) => !e.ok).length, lastRunAt: monitor.at(-1) ? new Date(monitor.at(-1)!.ts).toISOString() : null },
    outcomes: { ok: ev.filter((e) => e.ok).length, clientErrors: ev.filter((e) => !e.ok && e.status < 500).length, serverErrors: ev.filter((e) => e.status >= 500).length },
  };
}

export interface ErrorFilter { provider?: string; category?: string; severity?: 'warning' | 'error'; since?: number }
export const severity = (e: ApiEvent): 'warning' | 'error' => (e.status >= 500 || e.kind === 'frontend-error' || e.errorCategory === 'unauthorized' ? 'error' : 'warning');
export function errorList(all: readonly ApiEvent[], f: ErrorFilter, limit = 200) {
  return all.filter((e) => !e.ok && (!f.provider || e.provider === f.provider) && (!f.category || e.errorCategory === f.category) && (!f.severity || severity(e) === f.severity) && (!f.since || e.ts >= f.since))
    .slice(-limit).reverse()
    .map((e) => ({ at: new Date(e.ts).toISOString(), route: e.component ?? e.route, provider: e.provider, category: e.errorCategory, status: e.status || null, severity: severity(e), description: e.message ?? describe(e.errorCategory), correlationId: e.id }));
}
const DESC: Record<string, string> = {
  timeout: 'Provider did not respond within the timeout', upstream_unavailable: 'Could not connect to provider', unauthorized: 'Provider rejected credentials or subscription',
  rate_limited: 'Rate limit reached', bad_request: 'Invalid request parameters', invalid_response: 'Unexpected provider response shape', not_found: 'Resource not found / expired',
  not_configured: 'Integration not configured (missing environment variable)', upstream_error: 'Provider returned an error', unexpected_server_error: 'Unhandled server error',
};
const describe = (c: string | null) => (c ? DESC[c] ?? c : 'Unknown error');

export function searchActivity(all: readonly ApiEvent[], f: { since?: number; origin?: string; destination?: string; trip?: string; status?: 'ok' | 'failed' }, limit = 300) {
  return all.filter((e) => (e.kind === 'fare-search' || e.kind === 'flight-search') && e.source === 'user' && (!f.since || e.ts >= f.since)
    && (!f.origin || e.search?.origin === f.origin) && (!f.destination || e.search?.destination === f.destination)
    && (!f.trip || e.search?.trip === f.trip) && (!f.status || (f.status === 'ok') === e.ok))
    .slice(-limit).reverse()
    .map((e) => ({ at: new Date(e.ts).toISOString(), provider: e.provider, origin: e.search?.origin ?? null, destination: e.search?.destination ?? null, travelDate: e.search?.date ?? null, trip: e.search?.trip ?? null, cabin: e.search?.cabin ?? null, pax: e.search?.pax ?? null, results: e.results ?? null, status: e.ok ? 'ok' : e.errorCategory, cache: e.cache }));
}
