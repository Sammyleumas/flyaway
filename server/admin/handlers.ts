import { json, fail } from '../oag.ts';
import { clientIp, rateLimit } from '../rateLimit.ts';
import { events, instanceId, instanceStartedAt, record, redact } from '../telemetry.ts';
import { adminGuard } from './auth.ts';
import { aggregate, errorList, providerConfigured, providerHealth, PROVIDERS, searchActivity, type Range } from './metrics.ts';
import { activeProvider, aircraftHandler } from '../tracking/handlers.ts';
import { airportsHandler } from '../fares/handlers.ts';
import { searchHandler } from '../handlers.ts';

const NO_STORE = { 'Cache-Control': 'no-store' };
const RANGES: Range[] = ['today', '7d', '30d', '90d'];
const meta = () => ({
  dataSource: 'in-memory',
  instance: instanceId,
  collectingSince: new Date(instanceStartedAt).toISOString(),
  bufferedEvents: events().length,
  note: 'Measured by this server instance since it started. Serverless instances are recycled and do not share memory, so these figures are a recent, partial sample — not complete platform history. Full request logs are in Vercel → Logs.',
});

export function platformConfig() {
  const n = (k: string, d: number) => Number(process.env[k] ?? d);
  return {
    platformName: 'FLYAWAY', tagline: 'Your World, Your Flight, Your Way.',
    defaultCurrency: process.env.DEFAULT_CURRENCY ?? 'NGN', defaultCabin: 'economy',
    searchOptions: { tripTypes: ['one-way', 'round trip'], cabins: ['economy', 'premium_economy', 'business', 'first'], maxPassengers: 9, passengerTypes: ['adults', 'children', 'infants (seat)', 'infants (lap)'] },
    integrations: PROVIDERS.map((p) => ({ id: p.id, name: p.name, usedFor: p.usedFor, configured: providerConfigured(p.id) })),
    trackingMode: process.env.TRACKING_PROVIDER === 'demo' ? (process.env.VERCEL_ENV === 'production' ? 'opensky (demo refused in production)' : 'demo (synthetic)') : 'opensky',
    monitoring: {
      oagCacheSeconds: n('OAG_CACHE_TTL_SECONDS', 60), statusCacheSeconds: n('OAG_STATUS_CACHE_SECONDS', 15), faresCacheSeconds: n('FARES_CACHE_SECONDS', 120), trackingCacheSeconds: n('TRACKING_CACHE_SECONDS', 10),
      rateLimits: { oagPerMinute: n('RATE_LIMIT_PER_MINUTE', 30), faresPerMinute: n('FARES_RATE_LIMIT_PER_MINUTE', 10), trackingPerMinute: n('TRACKING_RATE_LIMIT_PER_MINUTE', 30) },
      telemetryBuffer: n('TELEMETRY_BUFFER_SIZE', 10000), scheduledAlertMonitoring: 'not configured (no shared alert store)',
    },
    maintenanceMode: process.env.MAINTENANCE_MODE === 'true',
    environment: process.env.VERCEL_ENV ?? 'local',
    secretsNote: 'Secret values are never displayed. Rotate them in Vercel → Project → Settings → Environment Variables, then redeploy.',
  };
}

/** GET /api/admin/overview?range= */
export async function adminOverview(req: Request) {
  const g = adminGuard(req); if (g) return g;
  const range = (new URL(req.url).searchParams.get('range') ?? '7d') as Range;
  if (!RANGES.includes(range)) return fail({ error: 'range must be today, 7d, 30d or 90d', code: 'bad_request' }, 400);
  const now = Date.now();
  return json({ ...meta(), metrics: aggregate(events(), range, now), providers: PROVIDERS.map((p) => ({ ...p, ...providerHealth(events(), p.id, now) })),
    users: { registered: null, guestSessions: null, savedFlights: null, activeAlerts: null, reason: 'No account system or shared storage: guest data stays in each browser and is not measurable server-side.' } }, 200, NO_STORE);
}

/** GET /api/admin/errors?provider=&category=&severity=&range= */
export async function adminErrors(req: Request) {
  const g = adminGuard(req); if (g) return g;
  const q = new URL(req.url).searchParams; const r = (q.get('range') ?? '7d') as Range;
  const since = RANGES.includes(r) ? (await import('./metrics.ts')).rangeStart(r, Date.now()) : undefined;
  const sev = q.get('severity'); 
  return json({ ...meta(), errors: errorList(events(), { provider: q.get('provider') || undefined, category: q.get('category') || undefined, severity: sev === 'error' || sev === 'warning' ? sev : undefined, since }) }, 200, NO_STORE);
}

/** GET /api/admin/activity?origin=&destination=&trip=&status=&range= */
export async function adminActivity(req: Request) {
  const g = adminGuard(req); if (g) return g;
  const q = new URL(req.url).searchParams; const r = (q.get('range') ?? '7d') as Range;
  const since = RANGES.includes(r) ? (await import('./metrics.ts')).rangeStart(r, Date.now()) : undefined;
  const iata = (k: string) => { const v = q.get(k)?.toUpperCase(); return v && /^[A-Z]{3}$/.test(v) ? v : undefined; };
  const st = q.get('status');
  return json({ ...meta(), searches: searchActivity(events(), { since, origin: iata('origin'), destination: iata('destination'), trip: q.get('trip') === 'return' || q.get('trip') === 'oneway' ? q.get('trip')! : undefined, status: st === 'ok' || st === 'failed' ? st : undefined }) }, 200, NO_STORE);
}

/** GET /api/admin/config — read-only platform configuration (no secret values). */
export async function adminConfig(req: Request) {
  const g = adminGuard(req); if (g) return g;
  return json(platformConfig(), 200, NO_STORE);
}

/**
 * GET /api/admin/probe?provider=opensky|ignav|oag — one controlled test request through FLYAWAY's own handler.
 * OpenSky: 1 small-area state query (≈1 credit). Ignav: one airport search (may count as a billed request).
 * OAG: one flight-number lookup for today (counts against the OAG subscription). Never runs automatically.
 */
export async function adminProbe(req: Request) {
  const g = adminGuard(req); if (g) return g;
  const p = new URL(req.url).searchParams.get('provider');
  const rl = rateLimit(`probe:${clientIp(req)}`, 6);
  if (!rl.ok) return fail({ error: 'Too many probes', code: 'rate_limited' }, 429, { 'Retry-After': String(rl.retryAfter) });
  const today = new Date().toISOString().slice(0, 10);
  const target: Record<string, [string, string, (r: Request) => Promise<Response>]> = {
    opensky: ['opensky', `https://probe.local/api/tracking/aircraft?lamin=51&lomin=-1&lamax=52&lomax=0`, aircraftHandler],
    ignav: ['ignav', `https://probe.local/api/airports?q=london`, airportsHandler],
    oag: ['oag', `https://probe.local/api/flights/search?carrier=BA&flightNumber=1&date=${today}`, searchHandler],
  };
  if (!p || !target[p]) return fail({ error: 'provider must be opensky, ignav or oag', code: 'bad_request' }, 400);
  if (p === 'opensky' && activeProvider().info.demo)
    return json({ provider: p, ok: false, status: 0, durationMs: 0, errorCategory: 'demo_mode', message: 'Tracking is running in demo mode (TRACKING_PROVIDER=demo), so OpenSky cannot be tested. Unset it to use OpenSky.', correlationId: '', at: new Date().toISOString() }, 200, NO_STORE);
  const [prov, url, handler] = target[p];
  const t0 = performance.now();
  const res = await handler(new Request(url, { headers: { 'x-forwarded-for': `probe-${clientIp(req)}` } }));
  const durationMs = Math.round(performance.now() - t0);
  let code: string | null = null; try { code = res.ok ? null : (await res.clone().json()).code ?? null; } catch { /* */ }
  const ev = record({ provider: prov as never, route: `probe:${p}`, kind: 'other', source: 'probe', status: res.status, ok: res.ok, durationMs, errorCategory: code, cache: (res.headers.get('x-flyaway-cache') as never) ?? null });
  return json({ provider: p, ok: res.ok, status: res.status, durationMs, errorCategory: code, correlationId: ev.id, at: new Date(ev.ts).toISOString() }, 200, NO_STORE);
}

/** POST /api/telemetry — frontend error reports (sanitised, rate-limited, no PII). */
export async function telemetryIntake(req: Request) {
  if (req.method !== 'POST') return fail({ error: 'Use POST', code: 'bad_request' }, 405);
  const rl = rateLimit(`tele:${clientIp(req)}`, 10);
  if (!rl.ok) return new Response(null, { status: 204 });
  let b: Record<string, unknown>;
  try { const t = await req.text(); if (t.length > 4000) return fail({ error: 'Too large', code: 'bad_request' }, 413); b = JSON.parse(t); } catch { return fail({ error: 'Invalid JSON', code: 'bad_request' }, 400); }
  const s = (k: string, n: number) => (typeof b[k] === 'string' ? redact(b[k] as string).slice(0, n) : '');
  const path = s('path', 120).replace(/\?.*$/, '');
  if (!s('message', 300)) return fail({ error: 'message required', code: 'bad_request' }, 400);
  record({ provider: 'frontend', route: path || 'unknown', component: s('component', 80) || 'app', kind: 'frontend-error', source: 'user', status: 0, ok: false, durationMs: 0, errorCategory: 'frontend_error', cache: null, message: s('message', 300) });
  return new Response(null, { status: 204 });
}

/** GET /api/config — public, non-secret runtime config (maintenance banner, branding). */
export async function publicConfig() {
  return json({ platformName: 'FLYAWAY', tagline: 'Your World, Your Flight, Your Way.', maintenanceMode: process.env.MAINTENANCE_MODE === 'true', maintenanceMessage: process.env.MAINTENANCE_MESSAGE ? redact(process.env.MAINTENANCE_MESSAGE).slice(0, 200) : null }, 200, { 'Cache-Control': 'public, max-age=60, s-maxage=60' });
}
