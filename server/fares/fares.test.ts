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
    expect(b.offers[0]).toMatchObject({ id: 'abcdef1234', price: { amount: 812.4, currency: 'USD', status: null }, carriers: ['ZZ'], outbound: { stops: 0, durationMinutes: 395 } });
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
    expect(b.links).toEqual([{ provider: 'ZZ Air', providerType: 'airline', fareName: 'Basic', price: { amount: 812, currency: 'USD', status: null }, url: 'https://book.example/zz?x=1', group: 0 }]);
  });
  it('validates the id and maps unknown fares to 404', async () => {
    expect((await bookingLinksHandler(new Request('https://x/api/fares/booking-links?id=../x'))).status).toBe(400);
    expect((await bookingLinksHandler(new Request('https://x/api/fares/booking-links?id=abcdef1234'), mock({}, 404))).status).toBe(404);
  });
});

describe('fare helpers', () => {
  it('price parsing tolerates shapes but never fabricates', () => {
    expect(parsePrice({ amount: '120.5', currency: 'EUR', status: 'verified' })).toEqual({ amount: 120.5, currency: 'EUR', status: 'verified' });
    expect(parsePrice(99, 'USD')).toEqual({ amount: 99, currency: 'USD', status: null });
    expect(parsePrice({ currency: 'USD' })).toBeNull();
    expect(parsePrice({ amount: -3 })).toBeNull();
  });
  it('query defaults', () => {
    expect(parseFareQuery(new URLSearchParams(Q))).toEqual({ origin: 'LOS', destination: 'LHR', departureDate: '2099-12-14', adults: 1, children: 0, infantsInSeat: 0, infantsOnLap: 0, cabinClass: 'economy' });
  });
});

// ---------------- Phase 6 scenarios (mocked Ignav; synthetic fictional carriers) ----------------
import { oneWayHandler, roundTripHandler, priceDetailsHandler, airportsHandler } from './handlers.ts';
import { isSafeBookingUrl, layovers, legMinutes, normalizeFares } from '../../shared/fares.ts';

describe('Phase 6', () => {
  it('1+3. one-way LOS→LHR via /api/fares/one-way (rejects a return date)', async () => {
    const f = mock({ itineraries: [IT('ow00000001', 500)] });
    expect((await oneWayHandler(R(Q), f)).status).toBe(200);
    expect((f as M).mock.calls[0][0]).toBe('https://ignav.com/api/fares/one-way');
    expect((await oneWayHandler(R(`${Q}&return=2099-12-20`), mock({}))).status).toBe(400);
  });
  it('2+4. round trip LHR→LOS via /api/fares/round-trip (requires return)', async () => {
    const f = mock({ itineraries: [] });
    const r = await roundTripHandler(R('origin=LHR&destination=LOS&date=2099-12-14&return=2099-12-28'), f);
    expect(r.status).toBe(200);
    expect(JSON.parse(((f as M).mock.calls[0][1] as RequestInit).body as string)).toMatchObject({ origin: 'LHR', destination: 'LOS', return_date: '2099-12-28' });
    expect((await roundTripHandler(R('origin=LHR&destination=LOS&date=2099-12-14'), mock({}))).status).toBe(400);
  });
  it('5+6. multiple passengers and business class map to documented fields', async () => {
    const f = mock({ itineraries: [] });
    await fareSearchHandler(R(`${Q}&adults=2&children=1&infantsInSeat=1&infantsOnLap=1&cabin=business`), f);
    expect(JSON.parse(((f as M).mock.calls[0][1] as RequestInit).body as string)).toMatchObject({ adults: 2, children: 1, infants_in_seat: 1, infants_on_lap: 1, cabin_class: 'business' });
  });
  it('passenger validation: total ≤ 9, lap infants ≤ adults', async () => {
    expect((await (await fareSearchHandler(R(`${Q}&adults=5&children=5`), mock({}))).json()).error).toMatch(/maximum of 9/);
    expect((await (await fareSearchHandler(R(`${Q}&adults=1&infantsOnLap=2`), mock({}))).json()).error).toMatch(/lap infant/);
  });
  it('11. no results → empty offers (no padding)', async () => {
    const b = await (await fareSearchHandler(R(Q), mock({ itineraries: [] }))).json();
    expect(b.offers).toEqual([]);
  });
  it('price status, bags and placeholder itineraries', () => {
    const r = normalizeFares({ itineraries: [
      IT('vv00000001', 640, { price: { amount: 640, currency: 'GBP', status: 'verified' }, bags: { carry_on: 1, checked: 0 } }),
      { ignav_id: 'ph00000001', price: { amount: 0, currency: 'USD', status: 'unverified' }, outbound: { segments: [] } },
    ] }, { origin: 'LOS', destination: 'LHR', departureDate: '2099-12-14', adults: 1, children: 0, infantsInSeat: 0, infantsOnLap: 0, cabinClass: 'economy' });
    expect(r.offers).toHaveLength(1);
    expect(r.offers[0].price).toEqual({ amount: 640, currency: 'GBP', status: 'verified' }); // provider currency kept
    expect(r.offers[0].bags).toEqual({ carryOn: 1, checked: 0 });
    expect(r.discarded).toBe(1);
  });
  it('layovers and total duration from provider UTC times', () => {
    const leg = { durationMinutes: null, stops: 1, segments: [
      { ...{ carrier: 'ZY', flightNumber: '1', from: 'LOS', to: 'CMN', departureLocal: null, arrivalLocal: null, durationMinutes: 270, aircraft: null }, departureUtc: '2099-12-14T07:10Z', arrivalUtc: '2099-12-14T11:40Z' },
      { ...{ carrier: 'ZY', flightNumber: '2', from: 'CMN', to: 'LHR', departureLocal: null, arrivalLocal: null, durationMinutes: 220, aircraft: null }, departureUtc: '2099-12-14T15:30Z', arrivalUtc: '2099-12-14T19:10Z' },
    ] };
    expect(layovers(leg)).toEqual([{ at: 'CMN', minutes: 230, changesAirport: false }]);
    expect(legMinutes(leg)).toBe(720);
  });
  it('16. expired fare offer → 404 from price-details', async () => {
    const r = await priceDetailsHandler(new Request('https://x/api/fares/price-details?id=expired0001'), mock({ error: { code: 'not_found' } }, 404));
    expect(r.status).toBe(404);
    expect((await r.json()).error).toMatch(/no longer available/);
  });
  it('price-details returns the re-confirmed itinerary and booking groups', async () => {
    const f = mock({ itinerary: IT('pd00000001', 777), booking_options: [
      { links: [{ provider_name: 'ZZ Air', url: 'https://zz.example/a' }] }, { links: [{ provider_name: 'ZW Air', url: 'https://zw.example/b' }] }] });
    const b = await (await priceDetailsHandler(new Request('https://x/api/fares/price-details?id=pd00000001'), f)).json();
    expect(b.itinerary).toMatchObject({ id: 'pd00000001', price: { amount: 777 } });
    expect(b.groups).toBe(2);
  });
  it('17. booking URL validation', () => {
    for (const ok of ['https://www.example-airline.com/book?fare=X&pax=1', 'https://a.b.co/x#y']) expect(isSafeBookingUrl(ok)).toBe(true);
    for (const bad of ['http://example.com', 'javascript:alert(1)', 'https://user:pw@example.com', 'https://localhost/x', 'https://10.0.0.1/x', 'data:text/html,hi', 'not a url', 'https://intranet/x'])
      expect(isSafeBookingUrl(bad)).toBe(false);
  });
  it('airport search proxies Ignav GET /api/airports with X-Api-Key and validates input', async () => {
    const f = mock([{ code: 'LOS', name: 'Murtala Muhammed International Airport', city: 'Lagos', country: 'Nigeria' }, { code: 'x1' }]);
    const r = await airportsHandler(new Request('https://x/api/airports?q=lagos'), f);
    const [url, init] = (f as M).mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://ignav.com/api/airports?q=lagos&limit=8');
    expect(init.headers).toMatchObject({ 'X-Api-Key': 'ignav_test_key' });
    expect((await r.json()).airports).toEqual([{ code: 'LOS', name: 'Murtala Muhammed International Airport', city: 'Lagos', country: 'Nigeria' }]);
    expect((await airportsHandler(new Request('https://x/api/airports?q=a'))).status).toBe(400);
  });
});
