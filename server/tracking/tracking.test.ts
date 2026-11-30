// Mocked provider responses only (shape per OpenSky REST docs). Synthetic values — not real aircraft.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aircraftByIdHandler, aircraftHandler, flightHandler, trackHandler } from './handlers.ts';
import { normalizeStates, _resetOpenSkyToken } from './opensky.ts';
import { _resetCache } from '../cache.ts';
import { _resetRateLimit } from '../rateLimit.ts';
import { classifyFreshness, isValidLatLon, parseBBox, parseFlightQuery } from '../../shared/tracking.ts';

type M = ReturnType<typeof vi.fn>;
const T = 1_764_540_000; // fixed epoch seconds for fixtures
//            icao24     callsign   country   tpos  lastc   lon     lat    baro   gnd   vel   trk   vr   sens geo   sq      spi  src
const SV = (o: Partial<Record<number, unknown>> = {}) => Object.assign(['3c6444', 'BAW75   ', 'Testland', T, T, 1.5, 48.2, 10668, false, 240.5, 283.4, -1.3, null, 10900, '1000', false, 0], o);
const resp = (states: unknown, status = 200, headers: Record<string, string> = {}) =>
  vi.fn(async () => new Response(JSON.stringify(typeof states === 'object' && states !== null && 'path' in (states as object) ? states : { time: T, states }), { status, headers })) as unknown as typeof fetch & M;
const R = (path: string) => new Request(`https://flyaway.test${path}`);

beforeEach(() => { _resetCache(); _resetRateLimit(); _resetOpenSkyToken(); delete process.env.TRACKING_PROVIDER; delete process.env.OPENSKY_CLIENT_ID; delete process.env.OPENSKY_CLIENT_SECRET; });
afterEach(() => { vi.restoreAllMocks(); delete process.env.TRACKING_TIMEOUT_MS; });

describe('OpenSky normalisation', () => {
  it('maps state-vector indices into the internal model (SI units kept)', () => {
    const { aircraft } = normalizeStates({ time: T, states: [SV()] });
    expect(aircraft[0]).toMatchObject({
      id: 'opensky:3c6444', icao24: '3c6444', callsign: 'BAW75', latitude: 48.2, longitude: 1.5, altitudeMeters: 10668,
      groundSpeedMetersPerSecond: 240.5, headingDegrees: 283.4, verticalRateMetersPerSecond: -1.3, onGround: false, squawk: '1000',
      lastUpdated: new Date(T * 1000).toISOString(), provider: 'OpenSky Network', registration: null, typeCode: null,
    });
  });
  it('drops missing/invalid coordinates and duplicate aircraft', () => {
    const r = normalizeStates({ time: T, states: [SV(), SV(), SV({ 0: 'aaaaaa', 6: null }), SV({ 0: 'bbbbbb', 6: 123 }), SV({ 0: 'cccccc', 5: 0, 6: 0 }), SV({ 0: 'not-hex' }), 'junk'] });
    expect(r.aircraft).toHaveLength(1);
    expect(r.discarded).toBe(6);
  });
  it('keeps nulls as nulls — missing altitude/heading are not zero, and zero stays zero', () => {
    const [a, b] = normalizeStates({ time: T, states: [SV({ 7: null, 10: null, 9: null }), SV({ 0: 'dddddd', 7: 0, 10: 0, 8: true })] }).aircraft;
    expect([a.altitudeMeters, a.headingDegrees, a.groundSpeedMetersPerSecond]).toEqual([null, null, null]);
    expect([b.altitudeMeters, b.headingDegrees, b.onGround]).toEqual([0, 0, true]);
  });
  it('handles OpenSky "states: null" and rejects unexpected shapes', () => {
    expect(normalizeStates({ time: T, states: null }).aircraft).toEqual([]);
    expect(() => normalizeStates({ nope: 1 })).toThrow();
  });
});

describe('shared validation', () => {
  it('coordinates', () => {
    expect(isValidLatLon(51.47, -0.45)).toBe(true);
    for (const [a, b] of [[91, 0], [0, 181], [NaN, 1], [null, 1], [0, 0], ['1', 2]]) expect(isValidLatLon(a, b)).toBe(false);
  });
  it('flight queries', () => {
    expect(parseFlightQuery('ba75')).toEqual({ kind: 'iata', designator: 'BA', number: '75' });
    expect(parseFlightQuery('U2 1234')).toEqual({ kind: 'iata', designator: 'U2', number: '1234' });
    expect(parseFlightQuery('BAW75')).toEqual({ kind: 'icao', designator: 'BAW', number: '75' });
    for (const bad of ['', '75', 'B', 'BA-75', '1234', 'TOOLONG12345']) expect(parseFlightQuery(bad)).toBeNull();
  });
  it('bbox', () => {
    expect(parseBBox(new URLSearchParams('lamin=40&lomin=-5&lamax=55&lomax=10'))).toEqual({ lamin: 40, lomin: -5, lamax: 55, lomax: 10 });
    expect(typeof parseBBox(new URLSearchParams('lamin=40&lomin=-5&lamax=35&lomax=10'))).toBe('string');
    expect(typeof parseBBox(new URLSearchParams('lamin=40'))).toBe('string');
  });
  it('freshness from the provider position timestamp', () => {
    const now = Date.parse('2026-11-30T12:00:00Z');
    expect(classifyFreshness('2026-11-30T11:59:30Z', now).freshness).toBe('live');
    expect(classifyFreshness('2026-11-30T11:50:00Z', now).freshness).toBe('recent');
    expect(classifyFreshness('2026-11-30T10:00:00Z', now)).toMatchObject({ freshness: 'stale', ageSeconds: 7200 });
    expect(classifyFreshness(null, now).freshness).toBe('unknown');
  });
});

describe('/api/tracking/aircraft', () => {
  it('passes a snapped bbox to OpenSky and filters to the viewport', async () => {
    const f = resp([SV(), SV({ 0: 'eeeeee', 6: 60 })]);
    const r = await aircraftHandler(R('/api/tracking/aircraft?lamin=45.3&lomin=0.2&lamax=50.1&lomax=3.9'), f);
    expect(r.status).toBe(200);
    const u = new URL((f as M).mock.calls[0][0] as string);
    expect(u.origin + u.pathname).toBe('https://opensky-network.org/api/states/all');
    expect(Object.fromEntries(u.searchParams)).toEqual({ lamin: '44', lomin: '0', lamax: '52', lomax: '4' });
    const b = await r.json();
    expect(b.aircraft.map((a: { icao24: string }) => a.icao24)).toEqual(['3c6444']);
    expect(b.provider).toMatchObject({ name: 'OpenSky Network', demo: false });
  });
  it('rejects bad bboxes before calling the provider', async () => {
    const f = resp([]);
    expect((await aircraftHandler(R('/api/tracking/aircraft?lamin=a&lomin=0&lamax=1&lomax=1'), f)).status).toBe(400);
    expect(f).not.toHaveBeenCalled();
  });
  it('uses OAuth2 client credentials when configured, and caches the token', async () => {
    process.env.OPENSKY_CLIENT_ID = 'id'; process.env.OPENSKY_CLIENT_SECRET = 'very-secret';
    const f = vi.fn(async (url: string) => url.includes('/token')
      ? new Response(JSON.stringify({ access_token: 'tok', expires_in: 1800 }))
      : new Response(JSON.stringify({ time: T, states: [] }))) as unknown as typeof fetch & M;
    await aircraftHandler(R('/api/tracking/aircraft?lamin=0&lomin=0&lamax=10&lomax=10'), f);
    await aircraftHandler(R('/api/tracking/aircraft?lamin=20&lomin=20&lamax=30&lomax=30'), f);
    const calls = (f as M).mock.calls;
    expect(calls.filter(([u]) => String(u).includes('/token'))).toHaveLength(1);
    expect(calls[0][0]).toBe('https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token');
    expect((calls[1][1] as RequestInit).headers).toMatchObject({ Authorization: 'Bearer tok' });
  });
  it('auth failure → safe 502; no secrets or provider body leaked', async () => {
    process.env.OPENSKY_CLIENT_ID = 'id'; process.env.OPENSKY_CLIENT_SECRET = 'very-secret';
    const f = vi.fn(async () => new Response('{"error":"invalid_client very-secret"}', { status: 401 })) as unknown as typeof fetch;
    const r = await aircraftHandler(R('/api/tracking/aircraft'), f);
    const text = await r.text();
    expect(r.status).toBe(502);
    expect(JSON.parse(text)).toEqual({ error: 'Aircraft tracking service authentication failed.', code: 'unauthorized' });
    expect(text).not.toContain('secret');
  });
  it('rate limit → 429 with OpenSky retry header forwarded', async () => {
    const r = await aircraftHandler(R('/api/tracking/aircraft'), resp(null, 429, { 'X-Rate-Limit-Retry-After-Seconds': '120' }));
    expect(r.status).toBe(429);
    expect(r.headers.get('Retry-After')).toBe('120');
  });
  it('timeout → 504', async () => {
    process.env.TRACKING_TIMEOUT_MS = '30';
    const hang = vi.fn((_u: string, init: RequestInit) => new Promise<Response>((_, rej) => init.signal!.addEventListener('abort', () => rej(init.signal!.reason)))) as unknown as typeof fetch;
    expect((await aircraftHandler(R('/api/tracking/aircraft'), hang)).status).toBe(504);
  });
  it('unexpected structure → 502 invalid_response', async () => {
    const f = vi.fn(async () => new Response('{"hello":1}')) as unknown as typeof fetch;
    expect((await (await aircraftHandler(R('/api/tracking/aircraft'), f)).json()).code).toBe('invalid_response');
  });
  it('caches identical viewports and collapses concurrent requests', async () => {
    const f = resp([SV()]);
    await Promise.all([aircraftHandler(R('/api/tracking/aircraft?lamin=45&lomin=0&lamax=50&lomax=4'), f), aircraftHandler(R('/api/tracking/aircraft?lamin=45.5&lomin=0.5&lamax=49&lomax=3'), f)]);
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe('/api/tracking/aircraft/:icao24', () => {
  it('validates the address and returns 404 when not broadcasting', async () => {
    expect((await aircraftByIdHandler(R('/api/tracking/aircraft/xyz'))).status).toBe(400);
    const r = await aircraftByIdHandler(R('/api/tracking/aircraft/3c6444'), resp(null));
    expect(r.status).toBe(404);
    _resetCache(); // the empty result above is (correctly) cached for the TTL
    const ok = await aircraftByIdHandler(R('/api/tracking/aircraft/3C6444'), resp([SV()]));
    expect((await ok.json()).aircraft.icao24).toBe('3c6444');
  });
});

describe('/api/tracking/flight', () => {
  it('resolves IATA flight number → ICAO callsign and returns a single match', async () => {
    const r = await flightHandler(R('/api/tracking/flight?flight=BA75'), resp([SV(), SV({ 0: 'ffffff', 1: 'AFR128' })]));
    const b = await r.json();
    expect(b.callsigns).toEqual(['BAW75']);
    expect(b.airline).toMatchObject({ iata: 'BA', icao: 'BAW', name: 'British Airways' });
    expect(b.matches).toHaveLength(1);
    expect(b.matches[0]).toMatchObject({ matchedBy: 'callsign', callsign: 'BAW75' });
  });
  it('returns multiple matches when several aircraft broadcast the callsign', async () => {
    const b = await (await flightHandler(R('/api/tracking/flight?flight=BAW75'), resp([SV(), SV({ 0: '111111' })]))).json();
    expect(b.matches).toHaveLength(2);
  });
  it('no broadcasting aircraft → empty matches (not a scheduled-flight substitute)', async () => {
    const b = await (await flightHandler(R('/api/tracking/flight?flight=AF128'), resp([SV()]))).json();
    expect(b.matches).toEqual([]);
    expect(b.callsigns).toEqual(['AFR128']);
  });
  it.each([['', /Enter a flight number/], ['12345', /like BA75/], ['ZZ99', /isn't in the FLYAWAY airline directory/]])('invalid input %j → 400', async (q, msg) => {
    const f = resp([]);
    const r = await flightHandler(R(`/api/tracking/flight?flight=${encodeURIComponent(q)}`), f);
    expect(r.status).toBe(400);
    expect((await r.json()).error).toMatch(msg);
    expect(f).not.toHaveBeenCalled();
  });
});

describe('/api/tracking/track', () => {
  it('returns provider path points, dropping invalid coordinates', async () => {
    const f = resp({ icao24: '3c6444', path: [[T, 48, 1, 10000, 280, false], [T + 60, 999, 1, 1, 1, false], [T + 120, 48.1, 1.2, null, null, false]] });
    const b = await (await trackHandler(R('/api/tracking/track?icao24=3c6444'), f)).json();
    expect(b.points).toHaveLength(2);
    expect(b.points[1]).toMatchObject({ altitudeMeters: null, headingDegrees: null });
  });
});

describe('demo provider', () => {
  it('is refused in Vercel production — real provider is used instead', async () => {
    process.env.TRACKING_PROVIDER = 'demo'; process.env.VERCEL_ENV = 'production';
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const f = resp([SV()]);
    const b = await (await aircraftHandler(R('/api/tracking/aircraft'), f)).json();
    expect(f).toHaveBeenCalled();
    expect(b.provider).toMatchObject({ name: 'OpenSky Network', demo: false });
    delete process.env.VERCEL_ENV;
  });
  it('is used only when TRACKING_PROVIDER=demo and is flagged everywhere', async () => {
    process.env.TRACKING_PROVIDER = 'demo';
    const f = resp([]);
    const b = await (await aircraftHandler(R('/api/tracking/aircraft'), f)).json();
    expect(f).not.toHaveBeenCalled();
    expect(b.provider.demo).toBe(true);
    expect(b.aircraft.length).toBeGreaterThan(100);
    expect(b.aircraft.every((a: { provider: string; callsign: string }) => a.provider.includes('synthetic') && a.callsign.startsWith('DEMO'))).toBe(true);
  });
});
