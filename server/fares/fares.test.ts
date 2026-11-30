// Mocked Ignav responses (shape per Ignav's published skill docs). Synthetic values — not real fares.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bookingLinksHandler, fareSearchHandler } from './handlers.ts';
import { _resetCache } from '../cache.ts';
import { _resetRateLimit } from '../rateLimit.ts';
import { parseFareQuery, parsePrice } from '../../shared/fares.ts';

type M = ReturnType<typeof vi.fn>;
const seg = (o: Record<string, unknown> = {}) => ({ marketing_carrier_code: 'ZZ', flight_number: '9001', origin: 'LOS', destination: 'LHR', departure_time_local: '2026-12-14T22:35', arrival_time_local: '2026-12-15T05:10', departure_time_utc: '2026-12-14T21:35Z', arrival_time_utc: '2026-12-15T05:10Z', duration_minutes: 395, aircraft: 'Boeing 787-9', ...o });
const IT = (id: string, amount: number, o: Record<string, unknown> = {}) => ({ ignav_id: id, price: { amount, currency: 'USD' }, outbound: { duration_minutes: 395, segments: [seg()] }, cabin_class: 'economy', requires_self_transfer: false, ...o });
const mock = (body: unknown, status = 200, headers: Record<string, string> = {}) => vi.fn(async () => new Response(JSON.stringify(body), { status, headers })) as unknown as typeof fetch & M;
const R = (q: string) => new Request(`https://flyaway.test/api/fares/search?${q}`);
const Q = 'origin=LOS&destination=LHR&date=2099-12-14';

beforeEach(() => { _resetCache(); _resetRateLimit(); process.env.IGNAV_API_KEY = 'ignav_test_key'; });
afterEach(() => { delete process.env.IGNAV_API_KEY; delete process.env.FARES_TIMEOUT_MS; });

describe('fare search', () => {
  it('posts the documented body to /fares/one-way with X-Api-Key and normalises itineraries', async () => {
    const f = mock({ origin: 'LOS', destination: 'LHR', departure_date: '2099-12-14', itineraries: [IT('abcdef1234', 812.4)] });
    const r = await fareSearchHandler(R(`${Q}&adults=2&cabin=business&maxStops=0`), f);
    expect(r.status).toBe(200);
    const [url, init] = (f as M).mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://ignav.com/api/fares/one-way');
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ 'X-Api-Key': 'ignav_test_key', 'Content-Type': 'application/json' });
    expect(JSON.parse(init.body as string)).toEqual({ origin: 'LOS', destination: 'LHR', departure_date: '2099-12-14', adults: 2, cabin_class: 'business', max_stops: 0 });
    const b = await r.json();
    expect(b.offers[0]).toMatchObject({ id: 'abcdef1234', price: { amount: 812.4, currency: 'USD' }, carriers: ['ZZ'], outbound: { stops: 0, durationMinutes: 395 } });
    expect(b.offers[0].outbound.segments[0]).toMatchObject({ flightNumber: '9001', departureLocal: '2026-12-14T22:35', aircraft: 'Boeing 787-9' });
    expect(JSON.stringify(b)).not.toContain('ignav_test_key');
  });
  it('uses /fares/round-trip with return_date', async () => {
    const f = mock({ itineraries: [IT('rt00000001', 1500, { inbound: { segments: [seg({ origin: 'LHR', destination: 'LOS' })] } })] });
    const b = await (await fareSearchHandler(R(`${Q}&return=2099-12-21`), f)).json();
    expect((f as M).mock.calls[0][0]).toBe('https://ignav.com/api/fares/round-trip');
    expect(JSON.parse(((f as M).mock.calls[0][1] as RequestInit).body as string).return_date).toBe('2099-12-21');
    expect(b.offers[0].inbound.segments[0].from).toBe('LHR');
  });
  it('never invents prices; drops records without id/segments; de-duplicates', async () => {
    const b = await (await fareSearchHandler(R(Q), mock({ itineraries: [IT('aaaaaaaa01', 0, { price: null }), IT('aaaaaaaa01', 5), { ignav_id: 'bbbbbbbb01' }, { outbound: { segments: [seg()] } }] }))).json();
    expect(b.offers).toHaveLength(1);
    expect(b.offers[0].price).toBeNull();
    expect(b.discarded).toBe(3);
  });
  it.each([
    ['origin=LO&destination=LHR&date=2099-12-14', /origin/],
    ['origin=LOS&destination=LOS&date=2099-12-14', /differ/],
    ['origin=LOS&destination=LHR&date=2000-01-01', /past/],
    [`${Q}&return=2099-12-01`, /return/],
    [`${Q}&adults=10`, /adults/],
    [`${Q}&cabin=luxury`, /cabin/],
  ])('rejects invalid input %s before calling Ignav', async (q, msg) => {
    const f = mock({});
    const r = await fareSearchHandler(R(q), f);
    expect(r.status).toBe(400);
    expect((await r.json()).error).toMatch(msg);
    expect(f).not.toHaveBeenCalled();
  });
  it.each([
    [401, 502, 'unauthorized'], [402, 502, 'unauthorized'], [403, 502, 'unauthorized'], [400, 400, 'bad_request'],
    [424, 502, 'upstream_error'], [429, 429, 'rate_limited'], [500, 502, 'upstream_error'],
  ])('maps Ignav %i → %i %s without leaking the provider body', async (up, status, code) => {
    const f = mock({ error: { type: 'x', code: 'y', message: 'secret detail ignav_test_key', field: 'origin' } }, up);
    const r = await fareSearchHandler(R(Q), f);
    const t = await r.text();
    expect(r.status).toBe(status);
    expect(JSON.parse(t).code).toBe(code);
    expect(t).not.toContain('secret detail');
  });
  it('missing key → 503 not_configured; timeout → 504; bad shape → invalid_response', async () => {
    delete process.env.IGNAV_API_KEY;
    expect((await fareSearchHandler(R(Q), mock({}))).status).toBe(503);
    process.env.IGNAV_API_KEY = 'k'; process.env.FARES_TIMEOUT_MS = '30';
    const hang = vi.fn((_u: string, i: RequestInit) => new Promise<Response>((_, rej) => i.signal!.addEventListener('abort', () => rej(i.signal!.reason)))) as unknown as typeof fetch;
    expect((await fareSearchHandler(R(Q), hang)).status).toBe(504);
    _resetCache();
    expect((await (await fareSearchHandler(R(Q), mock({ nope: 1 }))).json()).code).toBe('invalid_response');
  });
  it('caches identical searches (each Ignav call is billed)', async () => {
    const f = mock({ itineraries: [IT('cccccccc01', 99)] });
    await fareSearchHandler(R(Q), f); const r2 = await fareSearchHandler(R(Q), f);
    expect(f).toHaveBeenCalledTimes(1);
    expect(r2.headers.get('X-Flyaway-Cache')).toBe('HIT');
  });
});

describe('booking links', () => {
  it('sends only ignav_id and returns https links', async () => {
    const f = mock({ itinerary: {}, booking_options: [{ legs: [], links: [
      { provider_name: 'ZZ Air', provider_type: 'airline', fare_name: 'Basic', price: { amount: 812, currency: 'USD' }, url: 'https://book.example/zz?x=1' },
      { provider_name: 'Bad', url: 'javascript:alert(1)' }, { provider_name: 'Plain', url: 'http://insecure.example' }] }] });
    const r = await bookingLinksHandler(new Request('https://x/api/fares/booking-links?id=abcdef1234'), f);
    expect(JSON.parse(((f as M).mock.calls[0][1] as RequestInit).body as string)).toEqual({ ignav_id: 'abcdef1234' });
    const b = await r.json();
    expect(b.links).toEqual([{ provider: 'ZZ Air', providerType: 'airline', fareName: 'Basic', price: { amount: 812, currency: 'USD' }, url: 'https://book.example/zz?x=1' }]);
  });
  it('validates the id and maps unknown fares to 404', async () => {
    expect((await bookingLinksHandler(new Request('https://x/api/fares/booking-links?id=../x'))).status).toBe(400);
    expect((await bookingLinksHandler(new Request('https://x/api/fares/booking-links?id=abcdef1234'), mock({}, 404))).status).toBe(404);
  });
});

describe('fare helpers', () => {
  it('price parsing tolerates shapes but never fabricates', () => {
    expect(parsePrice({ amount: '120.5', currency: 'EUR' })).toEqual({ amount: 120.5, currency: 'EUR' });
    expect(parsePrice(99, 'USD')).toEqual({ amount: 99, currency: 'USD' });
    expect(parsePrice({ currency: 'USD' })).toBeNull();
    expect(parsePrice({ amount: -3 })).toBeNull();
  });
  it('query defaults', () => {
    expect(parseFareQuery(new URLSearchParams(Q))).toEqual({ origin: 'LOS', destination: 'LHR', departureDate: '2099-12-14', adults: 1, cabinClass: 'economy' });
  });
});
