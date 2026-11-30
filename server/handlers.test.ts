// Automated tests for the OAG integration layer.
// All upstream responses here are MOCKS injected via a fetch double. They are synthetic, never real
// flight data, and never reach the UI. Live verification requires a real OAG_API_KEY (see README).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { detailHandler, searchHandler } from './handlers.ts';
import { _resetRateLimit } from './rateLimit.ts';
import { _resetCache } from './cache.ts';

type FetchMock = ReturnType<typeof vi.fn>;
const mockFetch = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  vi.fn(async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers })) as unknown as typeof fetch & FetchMock;
const call = (f: unknown, i = 0) => (f as FetchMock).mock.calls[i] as [string, RequestInit];
const req = (q: string) => new Request(`https://flyaway.test/api/flights/search?${q}`);
const LOS_LHR = 'origin=LOS&destination=LHR&date=2026-11-30';

const MOCK_RECORD = { // synthetic, shape-only
  carrier: { iata: 'XX' }, flightNumber: 1, scheduleInstanceKey: 'mock-1',
  departure: { airport: { iata: 'LOS' }, date: { local: '2026-11-30' }, time: { local: '22:00' } },
  arrival: { airport: { iata: 'LHR' }, date: { local: '2026-12-01' }, time: { local: '05:00' } },
};

beforeEach(() => { _resetRateLimit(); _resetCache(); process.env.OAG_API_KEY = 'secret-test-key'; process.env.OAG_CACHE_TTL_SECONDS = '60'; });
afterEach(() => { delete process.env.OAG_API_KEY; delete process.env.OAG_CACHE_TTL_SECONDS; delete process.env.OAG_TIMEOUT_MS; vi.restoreAllMocks(); });

describe('1. valid airport search', () => {
  it('maps origin/destination/date to documented OAG v2 parameters and authenticates by header', async () => {
    const f = mockFetch({ data: [MOCK_RECORD], paging: { limit: 25, totalCount: 1, totalPages: 1 } });
    const r = await searchHandler(req('origin=los&destination=lhr&date=2026-11-30'), f);
    expect(r.status).toBe(200);
    const [url, init] = call(f);
    const u = new URL(url);
    expect(u.origin + u.pathname).toBe('https://api.oag.com/flight-instances/');
    expect(Object.fromEntries(u.searchParams)).toMatchObject({
      DepartureAirport: 'LOS', ArrivalAirport: 'LHR', DepartureDateTime: '2026-11-30T00:00/2026-11-30T23:59',
      CodeType: 'IATA', Content: 'Status', version: 'v2', Limit: '25',
    });
    expect(init.headers).toMatchObject({ 'Subscription-Key': 'secret-test-key' });
    const body = await r.json();
    expect(body).toMatchObject({ count: 1, totalCount: 1, source: 'oag' });
    expect(body.flights[0]).toMatchObject({ carrierIata: 'XX', flightNumber: '1', key: 'mock-1' });
  });
  it('accepts legacy from/to aliases and carrier + flight number searches', async () => {
    const f = mockFetch({ data: [] });
    await searchHandler(req('from=LOS&to=LHR&date=2026-11-30'), f);
    await searchHandler(req('carrier=ba&flightNumber=74&date=2026-11-30'), f);
    const u = new URL(call(f, 1)[0]);
    expect(u.searchParams.get('CarrierCode')).toBe('BA');
    expect(u.searchParams.get('FlightNumber')).toBe('74');
  });
});

describe('2–4. input validation (no upstream call)', () => {
  it.each([
    ['missing origin', 'destination=LHR&date=2026-11-30', /origin is required/],
    ['missing destination', 'origin=LOS&date=2026-11-30', /destination is required/],
    ['invalid date', 'origin=LOS&destination=LHR&date=2026-02-30', /valid YYYY-MM-DD/],
    ['missing date', 'origin=LOS&destination=LHR', /date is required/],
    ['malformed airport', 'origin=LAGOS&destination=LHR&date=2026-11-30', /IATA/],
    ['injection attempt', 'origin=LO%26S&destination=LHR&date=2026-11-30', /IATA/],
  ])('%s → 400', async (_n, q, msg) => {
    const f = mockFetch({});
    const r = await searchHandler(req(q), f);
    expect(r.status).toBe(400);
    expect((await r.json()).error).toMatch(msg);
    expect(f).not.toHaveBeenCalled();
  });
});

describe('5–6. credentials and subscription', () => {
  it('missing key → 503 not_configured, no upstream call', async () => {
    delete process.env.OAG_API_KEY;
    const f = mockFetch({});
    const r = await searchHandler(req(LOS_LHR), f);
    expect(r.status).toBe(503);
    expect((await r.json()).code).toBe('not_configured');
    expect(f).not.toHaveBeenCalled();
  });
  it.each([[401, 'invalid key'], [403, 'expired / unsubscribed product']])('upstream %i (%s) → safe auth error', async (status) => {
    const f = mockFetch({ message: 'Access denied due to invalid subscription key secret-test-key', internal: 'x' }, status, { 'x-internal-trace': 'abc' });
    const r = await searchHandler(req(LOS_LHR), f);
    const text = await r.text();
    expect(r.status).toBe(502);
    expect(JSON.parse(text)).toEqual({ error: 'Flight data service authentication failed.', code: 'unauthorized', status });
    expect(text).not.toContain('secret-test-key');       // upstream body is not forwarded
    expect(r.headers.get('x-internal-trace')).toBeNull(); // upstream headers are not forwarded
  });
});

describe('7. empty response', () => {
  it('returns an empty, well-formed page', async () => {
    const r = await searchHandler(req(LOS_LHR), mockFetch({ data: [], paging: { limit: 25, totalCount: 0, totalPages: 0 } }));
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ flights: [], count: 0, totalCount: 0 });
  });
});

describe('8. rate limits', () => {
  it('upstream 429 → 429 with Retry-After forwarded', async () => {
    const r = await searchHandler(req(LOS_LHR), mockFetch({}, 429, { 'Retry-After': '30' }));
    expect(r.status).toBe(429);
    expect(r.headers.get('Retry-After')).toBe('30');
    expect((await r.json()).error).toBe('Flight search is temporarily limited. Please try again shortly.');
  });
  it('local per-client limiter protects the subscription', async () => {
    process.env.RATE_LIMIT_PER_MINUTE = '2';
    const f = mockFetch({ data: [] });
    await searchHandler(req(LOS_LHR), f);
    await searchHandler(req('origin=LOS&destination=CDG&date=2026-11-30'), f);
    const r = await searchHandler(req('origin=LOS&destination=AMS&date=2026-11-30'), f);
    expect(r.status).toBe(429);
    expect(Number(r.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect(f).toHaveBeenCalledTimes(2);
    delete process.env.RATE_LIMIT_PER_MINUTE;
  });
});

describe('9. network failures', () => {
  it('timeout → 504 timeout (real AbortSignal.timeout against a hanging fetch)', async () => {
    process.env.OAG_TIMEOUT_MS = '50';
    const hang = vi.fn((_u: string, init: RequestInit) => new Promise<Response>((_, reject) => {
      init.signal!.addEventListener('abort', () => reject(init.signal!.reason));
    })) as unknown as typeof fetch;
    const r = await searchHandler(req(LOS_LHR), hang);
    expect(r.status).toBe(504);
    expect((await r.json()).code).toBe('timeout');
  });
  it('connection failure → 502 without leaking the URL or error text', async () => {
    const boom = vi.fn(async () => { throw new TypeError('fetch failed: https://api.oag.com/flight-instances/?secret'); }) as unknown as typeof fetch;
    const r = await searchHandler(req(LOS_LHR), boom);
    const text = await r.text();
    expect(r.status).toBe(502);
    expect(JSON.parse(text)).toEqual({ error: "We couldn't connect to the flight data service.", code: 'upstream_unavailable' });
  });
});

describe('10. pagination', () => {
  const next = 'https://api.oag.com/flight-instances?DepartureDate=2026-11-30&Limit=1&version=v2&After=202611302200-abc';
  it('returns OAG paging metadata and follows next verbatim with server-side credentials', async () => {
    const page1 = await searchHandler(req(LOS_LHR), mockFetch({ data: [MOCK_RECORD], paging: { limit: 1, totalCount: 23, totalPages: 23, next } }));
    const b = await page1.json();
    expect(b).toMatchObject({ totalCount: 23, totalPages: 23, next });
    const f = mockFetch({ data: [], paging: { limit: 1, totalCount: 23, totalPages: 23 } });
    const page2 = await searchHandler(req(`cursor=${encodeURIComponent(b.next)}`), f);
    expect(page2.status).toBe(200);
    expect(call(f)[0]).toBe(next);
    expect(call(f)[1].headers).toMatchObject({ 'Subscription-Key': 'secret-test-key' });
    expect((await page2.json()).next).toBeUndefined(); // last page: no next link → UI stops
  });
  it.each([
    'https://evil.example/flight-instances?After=x',
    'http://api.oag.com/flight-instances?After=x',
    'https://api.oag.com.evil.example/flight-instances',
    'https://api.oag.com/some-other-api',
    'javascript:alert(1)',
  ])('rejects untrusted cursor %s', async (c) => {
    const f = mockFetch({});
    expect((await searchHandler(req(`cursor=${encodeURIComponent(c)}`), f)).status).toBe(400);
    expect(f).not.toHaveBeenCalled();
  });
  it('drops an upstream next link pointing off-host', async () => {
    const r = await searchHandler(req(LOS_LHR), mockFetch({ data: [], paging: { next: 'https://evil.example/x' } }));
    expect((await r.json()).next).toBeUndefined();
  });
});

describe('11. missing optional fields', () => {
  it('omits absent fields instead of inventing them', async () => {
    const minimal = { carrier: { iata: 'XX' }, flightNumber: 2, departure: { airport: { iata: 'LOS' } }, arrival: { airport: { iata: 'LHR' } } };
    const r = await searchHandler(req(LOS_LHR), mockFetch({ data: [minimal] }));
    const f = (await r.json()).flights[0];
    expect(f.carrierIata).toBe('XX');
    for (const k of ['durationMinutes', 'aircraftIata', 'status', 'stops', 'key']) expect(f[k]).toBeUndefined();
    expect(f.departure.times).toEqual({});
  });
});

describe('12. unexpected response structure', () => {
  it.each([[{ unexpected: true }], [[1, 2]], ['<html>gateway</html>'], [{ data: 'nope' }]])('→ 502 invalid_response (%#)', async (body) => {
    const r = await searchHandler(req(LOS_LHR), mockFetch(body));
    expect(r.status).toBe(502);
    expect(await r.json()).toEqual({ error: 'The flight data service returned an unexpected response.', code: 'invalid_response' });
  });
});

describe('caching and duplicate-request protection', () => {
  it('serves repeat searches from cache within the TTL', async () => {
    const f = mockFetch({ data: [MOCK_RECORD] });
    const a = await searchHandler(req(LOS_LHR), f);
    const b = await searchHandler(req('origin=los&destination=lhr&date=2026-11-30'), f);
    expect(a.headers.get('X-Flyaway-Cache')).toBe('MISS');
    expect(b.headers.get('X-Flyaway-Cache')).toBe('HIT');
    expect(f).toHaveBeenCalledTimes(1);
    expect((await b.json()).fetchedAt).toBe((await a.json()).fetchedAt); // cached data keeps its original retrieval time
  });
  it('collapses concurrent identical requests into one upstream call', async () => {
    const f = mockFetch({ data: [] });
    await Promise.all([searchHandler(req(LOS_LHR), f), searchHandler(req(LOS_LHR), f), searchHandler(req(LOS_LHR), f)]);
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('does not cache errors, and can be disabled', async () => {
    const bad = mockFetch({}, 500);
    await searchHandler(req(LOS_LHR), bad); await searchHandler(req(LOS_LHR), bad);
    expect(bad).toHaveBeenCalledTimes(2);
    _resetCache(); process.env.OAG_CACHE_TTL_SECONDS = '0';
    const f = mockFetch({ data: [] });
    const r = await searchHandler(req(LOS_LHR), f); await searchHandler(req(LOS_LHR), f);
    expect(f).toHaveBeenCalledTimes(2);
    expect(r.headers.get('Cache-Control')).toBe('no-store');
  });
  it('different searches use different cache keys', async () => {
    const f = mockFetch({ data: [] });
    await searchHandler(req(LOS_LHR), f);
    await searchHandler(req('origin=LOS&destination=LHR&date=2026-12-01'), f);
    expect(f).toHaveBeenCalledTimes(2);
  });
});

describe('secret hygiene', () => {
  it('never writes the key to logs', async () => {
    const logs: string[] = [];
    vi.spyOn(console, 'log').mockImplementation((...a) => { logs.push(a.join(' ')); });
    vi.spyOn(console, 'error').mockImplementation((...a) => { logs.push(a.join(' ')); });
    await searchHandler(req(LOS_LHR), mockFetch({ data: [] }));
    await searchHandler(req('origin=LOS&destination=CDG&date=2026-11-30'), mockFetch({}, 401));
    expect(logs.length).toBeGreaterThan(0);
    expect(logs.join('\n')).not.toContain('secret-test-key');
  });
  it('rejects non-GET methods', async () => {
    const r = await searchHandler(new Request('https://x/api/flights/search', { method: 'POST' }));
    expect(r.status).toBe(405);
  });
});

describe('single-flight lookup', () => {
  it('builds /flight-instances/{DepartureDate}/{ScheduleInstanceKey}', async () => {
    const f = mockFetch({ data: [MOCK_RECORD] });
    const r = await detailHandler(new Request('https://x/api/flight?date=2026-11-30&key=mock-1'), f);
    expect(r.status).toBe(200);
    expect(call(f)[0]).toMatch(/^https:\/\/api\.oag\.com\/flight-instances\/2026-11-30\/mock-1\?.*version=v2/);
  });
  it('rejects path traversal in the key', async () => {
    expect((await detailHandler(new Request('https://x/api/flight?date=2026-11-30&key=../../x'))).status).toBe(400);
  });
});

// ---------------- Phase 4: details + status ----------------
import { statusHandler } from './handlers.ts';
import { MOCK_DETAIL } from '../test/fixtures/oag-mock.ts';
const dreq = (route: string, q: string) => new Request(`https://flyaway.test/api/flights/${route}?${q}`);
const VALID = 'date=2026-11-30&key=MOCK-ZZ9001-20261130';

describe('Phase 4: flight details', () => {
  it('opens a valid flight with mapped status and full times (scheduled/estimated, local+UTC)', async () => {
    const f = mockFetch(MOCK_DETAIL());
    const r = await detailHandler(dreq('details', VALID), f);
    expect(r.status).toBe(200);
    expect(call(f)[0]).toBe('https://api.oag.com/flight-instances/2026-11-30/MOCK-ZZ9001-20261130?Content=Status&CodeType=IATA&version=v2');
    const b = await r.json();
    expect(b.status).toEqual({ status: 'SCHEDULED', label: 'Scheduled', source: 'provider', provider: 'OAG', raw: 'Scheduled', updatedAt: '2026-11-30T18:02:00Z' });
    expect(b.flight.departure).toMatchObject({ iata: 'LOS', terminal: 'I', gate: 'E12',
      times: { scheduled: '2026-11-30T22:35', estimatedGate: '2026-11-30T22:55' }, timesUtc: { scheduled: '2026-11-30T21:35', estimatedGate: '2026-11-30T21:55' } });
    expect(b.flight.arrival.times.scheduled).toBe('2026-12-01T05:10'); // overnight arrival preserved
    expect(b.flight.distanceKm).toBe(5007);
  });
  it.each([['Delayed', 'DELAYED'], ['Cancelled', 'CANCELLED'], ['Diverted', 'DIVERTED'], ['InAir', 'IN_FLIGHT']])('maps provider status %s', async (state, code) => {
    const b = await (await detailHandler(dreq('details', VALID), mockFetch(MOCK_DETAIL({ state })))).json();
    expect(b.status.status).toBe(code);
  });
  it('missing status → UNKNOWN / source none (not inferred from the clock)', async () => {
    const b = await (await detailHandler(dreq('details', VALID), mockFetch(MOCK_DETAIL({ withStatus: false })))).json();
    expect(b.status).toMatchObject({ status: 'UNKNOWN', source: 'none', raw: null });
    expect(b.flight.departure.gate).toBeUndefined();
    expect(b.flight.departure.times.estimatedGate).toBeUndefined();
  });
  it('nonexistent flight → 404 with friendly copy', async () => {
    const r = await detailHandler(dreq('details', VALID), mockFetch({ message: 'not found' }, 404));
    expect(r.status).toBe(404);
    expect(await r.json()).toMatchObject({ code: 'not_found', error: 'This flight could not be found.' });
  });
  it('empty data[] → invalid_response, not a blank flight', async () => {
    const r = await detailHandler(dreq('details', VALID), mockFetch({ data: [] }));
    expect((await r.json()).code).toBe('invalid_response');
  });
  it.each([
    ['missing key', 'date=2026-11-30', /key is required/],
    ['invalid key', 'date=2026-11-30&key=a/b', /Invalid schedule instance key/],
    ['missing date', 'key=abc', /date is required/],
    ['invalid date', 'date=2026-13-01&key=abc', /Invalid departure date/],
  ])('%s → 400 without upstream call', async (_n, q, msg) => {
    const f = mockFetch({});
    const r = await detailHandler(dreq('details', q), f);
    expect(r.status).toBe(400);
    expect((await r.json()).error).toMatch(msg);
    expect(f).not.toHaveBeenCalled();
  });
  it('expired credentials → auth failure, rate limit → 429, timeout → 504', async () => {
    expect((await (await detailHandler(dreq('details', VALID), mockFetch({}, 403))).json()).code).toBe('unauthorized');
    _resetCache();
    expect((await detailHandler(dreq('details', VALID), mockFetch({}, 429, { 'Retry-After': '20' }))).headers.get('Retry-After')).toBe('20');
    _resetCache(); process.env.OAG_TIMEOUT_MS = '30';
    const hang = vi.fn((_u: string, init: RequestInit) => new Promise<Response>((_, rej) => init.signal!.addEventListener('abort', () => rej(init.signal!.reason)))) as unknown as typeof fetch;
    expect((await detailHandler(dreq('details', VALID), hang)).status).toBe(504);
  });
});

describe('Phase 4: status refresh endpoint', () => {
  it('uses its own short cache, separate from details', async () => {
    process.env.OAG_STATUS_CACHE_SECONDS = '15';
    const f = mockFetch(MOCK_DETAIL());
    await detailHandler(dreq('details', VALID), f);
    const s1 = await statusHandler(dreq('status', VALID), f);
    const s2 = await statusHandler(dreq('status', VALID), f);
    expect(f).toHaveBeenCalledTimes(2); // details + first status; second status is a cache hit
    expect(s1.headers.get('X-Flyaway-Cache')).toBe('MISS');
    expect(s2.headers.get('X-Flyaway-Cache')).toBe('HIT');
    expect(s1.headers.get('Cache-Control')).toContain('s-maxage=15');
    delete process.env.OAG_STATUS_CACHE_SECONDS;
  });
  it('reflects a changed provider status on refresh after the cache expires', async () => {
    process.env.OAG_STATUS_CACHE_SECONDS = '0';
    const a = await (await statusHandler(dreq('status', VALID), mockFetch(MOCK_DETAIL({ state: 'Scheduled' })))).json();
    const b = await (await statusHandler(dreq('status', VALID), mockFetch(MOCK_DETAIL({ state: 'Delayed' })))).json();
    expect([a.status.status, b.status.status]).toEqual(['SCHEDULED', 'DELAYED']);
    delete process.env.OAG_STATUS_CACHE_SECONDS;
  });
});
