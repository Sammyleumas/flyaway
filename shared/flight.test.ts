import { describe, expect, it } from 'vitest';
import { buildSearchParams, isSafeOagCursor, normalizeFlight, normalizePage, validateSearch } from './flight.ts';

// NOTE: These are shape-handling unit tests for the normaliser with a minimal,
// clearly synthetic record. They do not represent real OAG data and are never
// rendered by the application.
const synthetic = {
  carrier: { iata: 'XX', icao: 'XXX' },
  flightNumber: 1,
  scheduleInstanceKey: 'test-key',
  departure: { airport: { iata: 'LOS' }, date: { local: '2026-11-30' }, time: { local: '22:00' }, terminal: 'I' },
  arrival: { airport: { iata: 'LHR' }, date: { local: '2026-12-01' }, time: { local: '05:00' } },
  elapsedTime: 420,
  segmentInfo: { numberOfStops: 0 },
  statusDetails: [{ state: 'Scheduled', departure: { estimatedTime: { outGate: { local: '2026-11-30T22:10' } } } }],
};

describe('validateSearch', () => {
  it('accepts the LOS→LHR development query', () => {
    expect(validateSearch({ from: 'LOS', to: 'LHR', date: '2026-11-30' })).toBeNull();
  });
  it('rejects bad inputs', () => {
    expect(validateSearch({ from: 'LO', to: 'LHR', date: '2026-11-30' })).toMatch(/IATA/);
    expect(validateSearch({ from: 'LOS', to: 'LOS', date: '2026-11-30' })).toMatch(/differ/);
    expect(validateSearch({ from: 'LOS', to: 'LHR', date: '2026-02-30' })).toMatch(/date/);
    expect(validateSearch({ date: '2026-11-30' })).toBeTruthy();
    expect(validateSearch({ flightNumber: '123', date: '2026-11-30' })).toMatch(/carrier/);
  });
});

describe('buildSearchParams', () => {
  it('builds documented v2 parameters', () => {
    const p = buildSearchParams({ from: 'LOS', to: 'LHR', date: '2026-11-30' });
    expect(p.get('DepartureAirport')).toBe('LOS');
    expect(p.get('ArrivalAirport')).toBe('LHR');
    expect(p.get('DepartureDateTime')).toBe('2026-11-30T00:00/2026-11-30T23:59');
    expect(p.get('version')).toBe('v2');
    expect(p.get('CodeType')).toBe('IATA');
    expect(p.get('Content')).toBe('Status');
  });
});

describe('cursor safety', () => {
  it('only follows OAG URLs', () => {
    // Shapes documented by OAG for Flight Info and Schedules paging.
    expect(isSafeOagCursor('https://api.oag.com/flight-instances?DepartureDate=2022-05-28&Limit=1&version=1.0&After=202205280705-x')).toBe(true);
    expect(isSafeOagCursor('https://api.oag.com/flights?departuredate=2023-03-09&limit=1&cursor=00010cd3')).toBe(true);
    expect(isSafeOagCursor('https://api.oag.com/admin?x=1')).toBe(false);
    expect(isSafeOagCursor('https://user:pw@api.oag.com/flights')).toBe(false);
    expect(isSafeOagCursor('https://evil.example/flight-instances/')).toBe(false);
    expect(isSafeOagCursor('http://api.oag.com/flight-instances/')).toBe(false);
  });
});

describe('normalize', () => {
  it('maps fields defensively', () => {
    const f = normalizeFlight(synthetic)!;
    expect(f.carrierIata).toBe('XX');
    expect(f.flightNumber).toBe('1');
    expect(f.departure.times.scheduled).toBe('2026-11-30T22:00');
    expect(f.departure.times.estimatedGate).toBe('2026-11-30T22:10');
    expect(f.departure.terminal).toBe('I');
    expect(f.arrival.gate).toBeUndefined();
    expect(f.durationMinutes).toBe(420);
    expect(f.stops).toBe(0);
    expect(f.status).toBe('Scheduled');
    expect(f.aircraftIata).toBeUndefined();
  });
  it('rejects malformed envelopes and drops empty records', () => {
    expect(() => normalizePage({})).toThrow();
    const page = normalizePage({ data: [synthetic, {}, null], paging: { next: 'https://evil.example' } });
    expect(page.count).toBe(1);
    expect(page.next).toBeUndefined();
  });
  it('reads the documented paging envelope', () => {
    const page = normalizePage({ data: [synthetic], paging: { limit: 1, totalCount: 23, totalPages: 23,
      previous: 'https://api.oag.com/flights?departuredate=2023-03-09&limit=1&cursor=0000082f',
      next: 'https://api.oag.com/flights?departuredate=2023-03-09&limit=1&cursor=00010cd3' } });
    expect(page.totalCount).toBe(23);
    expect(page.totalPages).toBe(23);
    expect(page.next).toContain('cursor=00010cd3');
    expect(page.previous).toContain('cursor=0000082f');
  });
});
