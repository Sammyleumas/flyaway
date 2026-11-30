import { afterEach, describe, expect, it, vi } from 'vitest';
import { priceAlertCron } from './cronHandler.ts';
import type { AlertStore } from './priceMonitor.ts';
import type { PriceAlert } from '../../shared/alerts.ts';

// In-memory store fixture for testing the service contract only.
function memStore(alerts: PriceAlert[]) {
  const notices: string[] = [];
  const store: AlertStore = { listActive: async () => alerts, save: async (a) => { alerts = alerts.map((x) => (x.id === a.id ? a : x)); }, enqueueNotice: async (_a, n) => { if (!notices.includes(n.dedupeKey)) notices.push(n.dedupeKey); } };
  return { store, notices, get: () => alerts };
}
const A = (id: string, target: number): PriceAlert => ({ id, criteria: { origin: 'LOS', destination: 'LHR', departureDate: '2099-12-14', adults: 1, children: 0, infantsInSeat: 0, infantsOnLap: 0, cabinClass: 'economy', currency: 'USD' },
  targetPrice: target, baseline: null, status: 'active', createdAt: 't', updatedAt: 't', lastCheckedAt: null, lastCheckStatus: null, lastCheckError: null, lowestObserved: null, triggeredAt: null, lastNotifiedAmount: null });
const ig = (amount: number) => vi.fn(async () => new Response(JSON.stringify({ itineraries: [{ ignav_id: 'zz00000001', price: { amount, currency: 'USD', status: 'verified' }, cabin_class: 'economy', outbound: { segments: [{ marketing_carrier_code: 'ZZ', flight_number: '1', origin: 'LOS', destination: 'LHR' }] } }] }))) as unknown as typeof fetch;
const req = (tok?: string) => new Request('https://x/api/cron/price-alerts', { headers: tok ? { Authorization: `Bearer ${tok}` } : {} });
afterEach(() => { delete process.env.CRON_SECRET; delete process.env.IGNAV_API_KEY; });

describe('cron price monitor', () => {
  it('requires CRON_SECRET', async () => {
    expect((await priceAlertCron(req('x'))).status).toBe(401);
    process.env.CRON_SECRET = 'a-very-long-cron-secret';
    expect((await priceAlertCron(req('wrong-secret-value'))).status).toBe(401);
  });
  it('reports not configured (501) without a shared store — never claims to run', async () => {
    process.env.CRON_SECRET = 'a-very-long-cron-secret';
    const r = await priceAlertCron(req('a-very-long-cron-secret'), null);
    expect(r.status).toBe(501);
    expect((await r.json()).code).toBe('not_configured');
  });
  it('with a store: checks alerts, triggers, and de-duplicates across runs', async () => {
    process.env.CRON_SECRET = 'a-very-long-cron-secret'; process.env.IGNAV_API_KEY = 'k';
    const m = memStore([A('a', 600), A('b', 100)]);
    const r = await (await priceAlertCron(req('a-very-long-cron-secret'), m.store, ig(500))).json();
    expect(r).toMatchObject({ checked: 2, triggered: 1, errors: 0 });
    await priceAlertCron(req('a-very-long-cron-secret'), m.store, ig(500));
    expect(m.notices).toEqual(['a:target:500']);
  });
});
