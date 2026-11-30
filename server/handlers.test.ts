import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { detailHandler, searchHandler } from './handlers.ts';
import { _resetRateLimit } from './rateLimit.ts';

// The stub below is a transport double so the handler can be exercised without network access.
// Its payload is synthetic, clearly marked, and never reaches the UI.
const okFetch = (body: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
const req = (q: string) => new Request(`https://flyaway.test/api/flights?${q}`);

beforeEach(() => { _resetRateLimit(); process.env.OAG_API_KEY = 'test-key'; });
afterEach(() => { delete process.env.OAG_API_KEY; });

describe('searchHandler', () => {
  it('reports missing configuration honestly', async () => {
    delete process.env.OAG_API_KEY;
    const r = await searchHandler(req('from=LOS&to=LHR&date=2026-11-30'));
    expect(r.status).toBe(503);
    expect((await r.json()).code).toBe('not_configured');
  });
  it('rejects invalid input before calling OAG', async () => {
    const f = okFetch({});
    const r = await searchHandler(req('from=LO&to=LHR&date=2026-11-30'), f);
    expect(r.status).toBe(400);
    expect(f).not.toHaveBeenCalled();
  });
  it('sends the key as a header and the documented v2 query', async () => {
    const f = okFetch({ data: [], paging: { totalCount: 0 } });
    const r = await searchHandler(req('from=los&to=lhr&date=2026-11-30'), f);
    expect(r.status).toBe(200);
    const [url, init] = (f as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    const u = new URL(url as string);
    expect(u.origin + u.pathname).toBe('https://api.oag.com/flight-instances/');
    expect(u.searchParams.get('DepartureAirport')).toBe('LOS');
    expect(u.searchParams.get('ArrivalAirport')).toBe('LHR');
    expect(u.searchParams.get('version')).toBe('v2');
    expect(u.search).not.toContain('test-key');
    expect((init as RequestInit).headers).toMatchObject({ 'Subscription-Key': 'test-key' });
  });
  it('follows only OAG paging URLs verbatim', async () => {
    const f = okFetch({ data: [] });
    const next = 'https://api.oag.com/flight-instances?DepartureDate=2026-11-30&Limit=25&version=v2&After=abc';
    await searchHandler(req(`cursor=${encodeURIComponent(next)}`), f);
    expect((f as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0]).toBe(next);
    const bad = await searchHandler(req(`cursor=${encodeURIComponent('https://evil.example/flights')}`), f);
    expect(bad.status).toBe(400);
  });
  it('maps upstream 401 and 429', async () => {
    expect((await (await searchHandler(req('from=LOS&to=LHR&date=2026-11-30'), okFetch({}, 401))).json()).code).toBe('unauthorized');
    _resetRateLimit();
    const r = await searchHandler(req('from=LOS&to=LHR&date=2026-11-30'), okFetch({}, 429));
    expect(r.status).toBe(429);
  });
  it('flags an unexpected response shape', async () => {
    const r = await searchHandler(req('from=LOS&to=LHR&date=2026-11-30'), okFetch({ unexpected: true }));
    expect((await r.json()).code).toBe('invalid_response');
  });
  it('rate-limits a single client', async () => {
    process.env.RATE_LIMIT_PER_MINUTE = '2';
    const f = okFetch({ data: [] });
    await searchHandler(req('from=LOS&to=LHR&date=2026-11-30'), f);
    await searchHandler(req('from=LOS&to=LHR&date=2026-11-30'), f);
    const r = await searchHandler(req('from=LOS&to=LHR&date=2026-11-30'), f);
    expect(r.status).toBe(429);
    expect(r.headers.get('Retry-After')).toBeTruthy();
    delete process.env.RATE_LIMIT_PER_MINUTE;
  });
});

describe('detailHandler', () => {
  it('validates and builds the single-instance path', async () => {
    const f = okFetch({ data: [{ carrier: { iata: 'XX' }, flightNumber: 1, departure: { airport: { iata: 'LOS' } }, arrival: { airport: { iata: 'LHR' } } }] });
    const r = await detailHandler(new Request('https://x/api/flight?date=2026-11-30&key=abc-123'), f);
    expect(r.status).toBe(200);
    expect(String((f as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0])).toMatch(/^https:\/\/api\.oag\.com\/flight-instances\/2026-11-30\/abc-123\?/);
    expect((await detailHandler(new Request('https://x/api/flight?date=2026-11-30&key=../../x'))).status).toBe(400);
  });
});
