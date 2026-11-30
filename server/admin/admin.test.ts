// Phase 8 tests. Events below are recorded by FLYAWAY's own handlers against MOCKED providers, or are
// clearly synthetic fixtures for aggregation logic. No real traffic is represented.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { _resetTelemetry, events, record, redact, withTelemetry } from '../telemetry.ts';
import { _resetRateLimit } from '../rateLimit.ts';
import { _resetCache } from '../cache.ts';
import { adminActivity, adminConfig, adminErrors, adminOverview, adminProbe, telemetryIntake, publicConfig } from './handlers.ts';
import { aggregate, providerHealth } from './metrics.ts';
import { fareSearchHandler } from '../fares/handlers.ts';

const TOKEN = 'test-admin-token-0123456789abcdef';
const A = (path: string, tok: string | null = TOKEN) => new Request(`https://x${path}`, { headers: tok ? { Authorization: `Bearer ${tok}` } : {} });
beforeEach(() => { _resetTelemetry(); _resetRateLimit(); _resetCache(); process.env.ADMIN_API_TOKEN = TOKEN; process.env.IGNAV_API_KEY = 'ignav_SECRETVALUE123'; });
afterEach(() => { for (const k of ['ADMIN_API_TOKEN', 'IGNAV_API_KEY', 'VERCEL_ENV', 'ADMIN_ALLOW_PRODUCTION', 'OAG_API_KEY']) delete process.env[k]; });

describe('admin authorization (server-side)', () => {
  it('1+2+3. disabled without a token (404), rejects missing/wrong tokens (401), accepts the right one', async () => {
    delete process.env.ADMIN_API_TOKEN;
    expect((await adminOverview(A('/api/admin/overview'))).status).toBe(404);
    process.env.ADMIN_API_TOKEN = TOKEN;
    expect((await adminOverview(A('/api/admin/overview', null))).status).toBe(401);
    expect((await adminOverview(A('/api/admin/overview', 'wrong'))).status).toBe(401);
    expect((await adminOverview(A('/api/admin/overview'))).status).toBe(200);
    for (const h of [adminErrors, adminActivity, adminConfig]) expect((await h(A('/api/admin/x', null))).status).toBe(401);
  });
  it('short tokens are treated as disabled; brute force is rate-limited', async () => {
    process.env.ADMIN_API_TOKEN = 'short';
    expect((await adminOverview(A('/api/admin/overview', 'short'))).status).toBe(404);
    process.env.ADMIN_API_TOKEN = TOKEN;
    let last = 0;
    for (let i = 0; i < 7; i++) last = (await adminOverview(A('/api/admin/overview', `bad-${i}`))).status;
    expect(last).toBe(429);
  });
  it('refused on Vercel production unless explicitly allowed', async () => {
    process.env.VERCEL_ENV = 'production';
    expect((await adminOverview(A('/api/admin/overview'))).status).toBe(403);
    process.env.ADMIN_ALLOW_PRODUCTION = 'true';
    expect((await adminOverview(A('/api/admin/overview'))).status).toBe(200);
  });
});

describe('request telemetry', () => {
  it('records provider, timing, status, category, correlation id and search attributes', async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ itineraries: [] }))) as unknown as typeof fetch;
    const route = withTelemetry({ provider: 'ignav', route: '/api/fares/one-way', kind: 'fare-search' }, (r) => fareSearchHandler(r, f));
    const res = await route(new Request('https://x/api/fares/one-way?origin=LOS&destination=LHR&date=2099-12-14&adults=2&cabin=business'));
    expect(res.headers.get('x-correlation-id')).toMatch(/^[0-9a-f-]{36}$/);
    const e = events().at(-1)!;
    expect(e).toMatchObject({ provider: 'ignav', route: '/api/fares/one-way', kind: 'fare-search', status: 200, ok: true, results: 0, search: { origin: 'LOS', destination: 'LHR', date: '2099-12-14', trip: 'oneway', cabin: 'business', pax: 2 } });
    expect(e.id).toBe(res.headers.get('x-correlation-id'));
    expect(typeof e.durationMs).toBe('number');
  });
  it('6+8. classifies provider failures and timeouts; flags alert-check traffic', async () => {
    process.env.FARES_TIMEOUT_MS = '20';
    const hang = vi.fn((_u: string, i: RequestInit) => new Promise<Response>((_, rej) => i.signal!.addEventListener('abort', () => rej(i.signal!.reason)))) as unknown as typeof fetch;
    const route = withTelemetry({ provider: 'ignav', route: '/api/fares/one-way', kind: 'fare-search' }, (r) => fareSearchHandler(r, hang));
    await route(new Request('https://x/api/fares/one-way?origin=LOS&destination=LHR&date=2099-12-14', { headers: { 'X-Flyaway-Source': 'alert-check' } }));
    expect(events().at(-1)).toMatchObject({ ok: false, status: 504, errorCategory: 'timeout', source: 'alert-check' });
    delete process.env.FARES_TIMEOUT_MS;
  });
  it('unexpected handler crashes become safe 500s with a correlation id', async () => {
    const r = await withTelemetry({ provider: 'internal', route: '/x', kind: 'other' }, async () => { throw new Error('boom at /secret/path'); })(new Request('https://x/x'));
    const b = await r.json();
    expect(r.status).toBe(500); expect(b.correlationId).toBe(r.headers.get('x-correlation-id')); expect(JSON.stringify(b)).not.toContain('boom');
  });
  it('16. redacts secrets and personal data from logs and messages', () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    record({ provider: 'frontend', route: '/x', kind: 'frontend-error', source: 'user', status: 0, ok: false, durationMs: 0, errorCategory: 'frontend_error', cache: null,
      message: 'failed with ignav_SECRETVALUE123 and Authorization: Bearer abc.def for jane@example.com' });
    const logged = spy.mock.calls.map((c) => String(c[0])).join('\n');
    expect(logged).not.toContain('SECRETVALUE123'); expect(logged).not.toContain('abc.def'); expect(logged).not.toContain('jane@example.com');
    expect(events().at(-1)!.message).toContain('[REDACTED]');
    expect(redact('x-api-key=ignav_ABCDEFGH123')).not.toContain('ABCDEFGH');
    spy.mockRestore();
  });
});

// ---- synthetic event fixtures for aggregation (labelled; not real traffic) ----
const now = Date.parse('2026-11-30T12:00:00Z');
const ev = (o: Partial<Parameters<typeof record>[0]> & { ts: number }) => record({ provider: 'ignav', route: '/api/fares/one-way', kind: 'fare-search', source: 'user', status: 200, ok: true, durationMs: 400, errorCategory: null, cache: 'MISS', ...o });

describe('analytics aggregation', () => {
  it('4+11+12. totals, date ranges, top routes and fare/tracking activity from recorded events only', () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    ev({ ts: now - 3_600_000, search: { origin: 'LOS', destination: 'LHR', date: '2026-12-14', trip: 'oneway' }, results: 12 });
    ev({ ts: now - 7_200_000, search: { origin: 'LOS', destination: 'LHR', date: '2026-12-14', trip: 'oneway' }, results: 0 });
    ev({ ts: now - 3 * 864e5, search: { origin: 'ABV', destination: 'DXB' }, ok: false, status: 502, errorCategory: 'upstream_unavailable' });
    ev({ ts: now - 40 * 864e5, search: { origin: 'ACC', destination: 'JFK' } });
    ev({ ts: now - 50, search: { origin: 'LOS', destination: 'LOS' }, ok: false, status: 400, errorCategory: 'bad_request' });
    ev({ ts: now - 1000, provider: 'opensky', kind: 'tracking', route: '/api/tracking/aircraft', results: 50, stale: 3 });
    ev({ ts: now - 900, provider: 'opensky', kind: 'tracking', route: '/api/tracking/aircraft/:icao24', ok: false, status: 404, errorCategory: 'not_found' });
    ev({ ts: now - 800, source: 'alert-check', search: { origin: 'LOS', destination: 'LHR' } });
    const all = events();
    const today = aggregate(all, 'today', now), week = aggregate(all, '7d', now), q = aggregate(all, '90d', now);
    expect(today.totals.searches).toBe(3);
    expect(week.totals).toMatchObject({ searches: 4, successful: 2, failed: 2 });
    expect(q.totals.searches).toBe(5);
    expect(week.topRoutes).toEqual([{ key: 'LOS → LHR', count: 2 }, { key: 'ABV → DXB', count: 1 }]); // invalid LOS→LOS excluded
    expect(week.fareActivity).toMatchObject({ searches: 4, successful: 1, empty: 1, providerErrors: 1, invalid: 1 });
    expect(week.trackingActivity).toMatchObject({ requests: 2, successful: 1, unavailable: 1, stalePositions: 3 });
    expect(week.alertMonitoring).toMatchObject({ requests: 1, successful: 1 });
    expect(week.series).toHaveLength(7);
  });
  it('14. empty data → zero counts, null averages, unknown provider status (never invented)', () => {
    const m = aggregate([], '7d', now);
    expect(m.totals.searches).toBe(0); expect(m.series.every((d) => d.avgMs === null)).toBe(true);
    process.env.OAG_API_KEY = 'x';
    expect(providerHealth([], 'oag', now)).toMatchObject({ status: 'unknown', avgResponseMs: null, lastSuccessAt: null });
    delete process.env.OAG_API_KEY;
    expect(providerHealth([], 'oag', now).status).toBe('not_configured');
  });
  it('5+7+9. provider status: operational / degraded / unavailable from recorded outcomes; cache hits ignored', () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    for (let i = 0; i < 10; i++) ev({ ts: now - i * 1000, durationMs: 300 + i });
    expect(providerHealth(events(), 'ignav', now)).toMatchObject({ status: 'operational', avgResponseMs: 305 });
    for (let i = 0; i < 5; i++) ev({ ts: now + i, ok: false, status: 504, errorCategory: 'timeout' });
    expect(providerHealth(events(), 'ignav', now).status).toBe('unavailable');
    ev({ ts: now + 10 }); ev({ ts: now + 11, cache: 'HIT', ok: false, status: 502, errorCategory: 'timeout' });
    expect(providerHealth(events(), 'ignav', now).status).toBe('degraded');
    const tracking = providerHealth(events(), 'opensky', now);
    expect(tracking.configured).toBe('anonymous');
    // a 404 "aircraft not broadcasting" is a valid answer, not a provider failure
    ev({ ts: now + 20, provider: 'opensky', kind: 'tracking', ok: false, status: 404, errorCategory: 'not_found' });
    expect(providerHealth(events(), 'opensky', now)).toMatchObject({ status: 'operational', errors: 0 });
  });
});

describe('admin endpoints', () => {
  it('overview marks data as in-memory and user metrics as unavailable; config never exposes secrets', async () => {
    const o = await (await adminOverview(A('/api/admin/overview?range=30d'))).json();
    expect(o.dataSource).toBe('in-memory'); expect(o.users.registered).toBeNull();
    expect((await adminOverview(A('/api/admin/overview?range=bogus'))).status).toBe(400);
    const c = await (await adminConfig(A('/api/admin/config'))).text();
    expect(c).not.toContain('SECRETVALUE'); expect(c).not.toContain(TOKEN);
    expect(JSON.parse(c).integrations.find((i: { id: string }) => i.id === 'ignav').configured).toBe(true);
  });
  it('10. errors table with filters; activity with filters', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    ev({ ts: Date.now(), ok: false, status: 429, errorCategory: 'rate_limited', search: { origin: 'LOS', destination: 'LHR', trip: 'oneway' } });
    ev({ ts: Date.now(), provider: 'opensky', kind: 'tracking', ok: false, status: 502, errorCategory: 'upstream_unavailable' });
    const all = (await (await adminErrors(A('/api/admin/errors'))).json()).errors;
    expect(all).toHaveLength(2);
    expect(all[0]).toHaveProperty('correlationId');
    const os = (await (await adminErrors(A('/api/admin/errors?provider=opensky'))).json()).errors;
    expect(os).toHaveLength(1); expect(os[0]).toMatchObject({ severity: 'error', category: 'upstream_unavailable' });
    const act = (await (await adminActivity(A('/api/admin/activity?origin=LOS&status=failed'))).json()).searches;
    expect(act).toHaveLength(1); expect(act[0]).toMatchObject({ origin: 'LOS', destination: 'LHR', status: 'rate_limited' });
    expect(Object.keys(act[0])).not.toContain('ip');
  });
  it('frontend error intake validates, redacts and rate-limits', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const post = (b: unknown) => telemetryIntake(new Request('https://x/api/telemetry', { method: 'POST', body: typeof b === 'string' ? b : JSON.stringify(b) }));
    expect((await post({ message: 'TypeError: x is undefined (token=abc123)', component: 'FareResults', path: '/flights/results?from=LOS&email=a@b.co' })).status).toBe(204);
    expect(events().at(-1)).toMatchObject({ provider: 'frontend', route: '/flights/results', kind: 'frontend-error' });
    expect(events().at(-1)!.message).not.toContain('abc123');
    expect((await post('nope')).status).toBe(400);
    expect((await post({})).status).toBe(400);
    expect((await telemetryIntake(new Request('https://x/api/telemetry'))).status).toBe(405);
  });
  it('public config exposes only non-secret fields', async () => {
    process.env.MAINTENANCE_MODE = 'true';
    const b = await (await publicConfig()).json();
    expect(b).toEqual({ platformName: 'FLYAWAY', tagline: 'Your World, Your Flight, Your Way.', maintenanceMode: true, maintenanceMessage: null });
    delete process.env.MAINTENANCE_MODE;
  });
});

describe('controlled probes', () => {
  it('never reports demo tracking as a successful OpenSky test', async () => {
    process.env.TRACKING_PROVIDER = 'demo';
    const b = await (await adminProbe(A('/api/admin/probe?provider=opensky'))).json();
    expect(b).toMatchObject({ ok: false, errorCategory: 'demo_mode' });
    delete process.env.TRACKING_PROVIDER;
    expect((await adminProbe(A('/api/admin/probe?provider=evil'))).status).toBe(400);
    expect((await adminProbe(A('/api/admin/probe?provider=opensky', null))).status).toBe(401);
  });
});
