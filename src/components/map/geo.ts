import type { Feature, FeatureCollection, LineString, Point } from 'geojson';
import type { AircraftPosition, TrackPoint } from '../../../shared/tracking.ts';

export const emptyFC = (): FeatureCollection => ({ type: 'FeatureCollection', features: [] });

/** One feature per aircraft id (de-duplicated). Heading is passed through only when the provider supplied it. */
export function aircraftToGeoJSON(list: AircraftPosition[]): FeatureCollection<Point> {
  const seen = new Set<string>();
  const features: Feature<Point>[] = [];
  for (const a of list) {
    if (seen.has(a.id)) continue;
    seen.add(a.id);
    features.push({
      type: 'Feature', id: features.length,
      geometry: { type: 'Point', coordinates: [a.longitude, a.latitude] },
      properties: { id: a.id, callsign: a.callsign ?? '', hasHeading: a.headingDegrees !== null, heading: a.headingDegrees ?? 0, onGround: a.onGround === true },
    });
  }
  return { type: 'FeatureCollection', features };
}

/** Great-circle interpolation between two airports — a SIMPLIFIED route, not a flown path. */
export function greatCircle(a: [number, number], b: [number, number], steps = 64): Feature<LineString> {
  const toR = (d: number) => (d * Math.PI) / 180, toD = (r: number) => (r * 180) / Math.PI;
  const [lon1, lat1, lon2, lat2] = [toR(a[0]), toR(a[1]), toR(b[0]), toR(b[1])];
  const d = 2 * Math.asin(Math.sqrt(Math.sin((lat2 - lat1) / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin((lon2 - lon1) / 2) ** 2));
  const coords: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    if (d === 0) { coords.push(a); continue; }
    const A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d);
    const x = A * Math.cos(lat1) * Math.cos(lon1) + B * Math.cos(lat2) * Math.cos(lon2);
    const y = A * Math.cos(lat1) * Math.sin(lon1) + B * Math.cos(lat2) * Math.sin(lon2);
    const z = A * Math.sin(lat1) + B * Math.sin(lat2);
    coords.push([toD(Math.atan2(y, x)), toD(Math.atan2(z, Math.sqrt(x * x + y * y)))]);
  }
  // unwrap across the antimeridian so the line doesn't streak across the map
  for (let i = 1; i < coords.length; i++) {
    while (coords[i][0] - coords[i - 1][0] > 180) coords[i][0] -= 360;
    while (coords[i][0] - coords[i - 1][0] < -180) coords[i][0] += 360;
  }
  return { type: 'Feature', properties: { kind: 'simplified' }, geometry: { type: 'LineString', coordinates: coords } };
}

export function trackToLine(points: TrackPoint[]): FeatureCollection {
  if (points.length < 2) return emptyFC();
  return { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { kind: 'flown' }, geometry: { type: 'LineString', coordinates: points.map((p) => [p.longitude, p.latitude]) } }] };
}
