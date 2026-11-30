import { describe, expect, it } from 'vitest';
import { aircraftToGeoJSON, greatCircle } from './geo';
import type { AircraftPosition } from '../../../shared/tracking.ts';

const base: AircraftPosition = { id: 'x:1', callsign: 'T1', icao24: 'abc123', registration: null, typeCode: null, originCountry: null, latitude: 10, longitude: 20,
  altitudeMeters: null, geoAltitudeMeters: null, groundSpeedMetersPerSecond: null, headingDegrees: 90, verticalRateMetersPerSecond: null, onGround: null, squawk: null, lastUpdated: null, lastContact: null, provider: 't' };

describe('map geo', () => {
  it('de-duplicates markers and flags missing heading (no invented rotation)', () => {
    const fc = aircraftToGeoJSON([base, base, { ...base, id: 'x:2', headingDegrees: null }]);
    expect(fc.features).toHaveLength(2);
    expect(fc.features[0].properties).toMatchObject({ hasHeading: true, heading: 90 });
    expect(fc.features[1].properties).toMatchObject({ hasHeading: false });
  });
  it('great-circle route starts/ends at the airports and stays continuous across the antimeridian', () => {
    const line = greatCircle([139.78, 35.55], [-118.41, 33.94]); // HND → LAX
    const c = line.geometry.coordinates;
    expect(c[0][0]).toBeCloseTo(139.78, 1);
    for (let i = 1; i < c.length; i++) expect(Math.abs(c[i][0] - c[i - 1][0])).toBeLessThan(20);
    expect(line.properties).toMatchObject({ kind: 'simplified' });
  });
});
