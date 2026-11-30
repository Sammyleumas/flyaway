// ⚠️ SYNTHETIC TEST FIXTURES — NOT REAL FLIGHTS.
// Shape follows the OAG Flight Info field paths the normaliser reads. Carrier "ZZ" is deliberately
// fictional. Used only by automated tests and the clearly-labelled preview screenshots.
export const MOCK_DETAIL = (overrides: { state?: string; withStatus?: boolean } = {}) => ({
  data: [{
    carrier: { iata: 'ZZ', icao: 'ZZZ' }, flightNumber: 9001, scheduleInstanceKey: 'MOCK-ZZ9001-20261130',
    departure: { airport: { iata: 'LOS' }, terminal: 'I', date: { local: '2026-11-30', utc: '2026-11-30' }, time: { local: '22:35', utc: '21:35' } },
    arrival: { airport: { iata: 'LHR' }, terminal: '5', date: { local: '2026-12-01', utc: '2026-12-01' }, time: { local: '05:10', utc: '05:10' } },
    elapsedTime: 395, aircraftType: { iata: '789' }, segmentInfo: { numberOfStops: 0 },
    distance: { accumulatedGreatCircleKilometers: 5007 },
    ...(overrides.withStatus === false ? {} : {
      statusDetails: [{
        state: overrides.state ?? 'Scheduled', updatedAt: '2026-11-30T18:02:00Z',
        departure: { gate: 'E12', estimatedTime: { outGate: { local: '2026-11-30T22:55', utc: '2026-11-30T21:55' } } },
        arrival: { estimatedTime: { inGate: { local: '2026-12-01T05:28', utc: '2026-12-01T05:28' } } },
      }],
    }),
  }],
});
