// ⚠️ DEMO PROVIDER — SYNTHETIC AIRCRAFT. Enabled ONLY when TRACKING_PROVIDER=demo.
// Every record is flagged (provider "FLYAWAY Demo (synthetic)", callsigns DEMO###, invalid-range ICAO24 "~").
// Used for UI development, automated tests and labelled previews. Never presented as live.
import type { AircraftPosition, BBox } from '../../shared/tracking.ts';
import type { TrackingProvider } from './types.ts';

const N = 260;
function synth(now: number): AircraftPosition[] {
  const out: AircraftPosition[] = [];
  for (let i = 0; i < N; i++) {
    const r = (k: number) => { const x = Math.sin(i * 9301 + k * 49297) * 233280; return x - Math.floor(x); };
    const heading = i % 23 === 0 ? null : Math.round(r(1) * 360);
    const speed = 180 + r(2) * 70; // m/s
    const t = (now / 1000) % 86400;
    const lat0 = -50 + r(3) * 110, lon0 = -180 + r(4) * 360;
    const h = ((heading ?? 0) * Math.PI) / 180, d = (speed * t) / 111_000 / 50;
    const lat = Math.max(-80, Math.min(80, lat0 + Math.cos(h) * (d % 8)));
    const lon = ((lon0 + Math.sin(h) * (d % 8) + 540) % 360) - 180;
    out.push({
      id: `demo:${i}`, callsign: `DEMO${String(i).padStart(3, '0')}`, icao24: null, registration: null, typeCode: null,
      originCountry: null, latitude: +lat.toFixed(4), longitude: +lon.toFixed(4),
      altitudeMeters: i % 17 === 0 ? null : Math.round(8000 + r(5) * 4000), geoAltitudeMeters: null,
      groundSpeedMetersPerSecond: Math.round(speed), headingDegrees: heading, verticalRateMetersPerSecond: Math.round((r(6) - 0.5) * 10),
      onGround: false, squawk: null,
      lastUpdated: new Date(now - (i % 40 === 0 ? 1_200_000 : (i % 7) * 5000)).toISOString(), // a few deliberately stale
      lastContact: new Date(now).toISOString(), provider: 'FLYAWAY Demo (synthetic)',
    });
  }
  return out;
}
const inside = (a: AircraftPosition, b: BBox) => a.latitude >= b.lamin && a.latitude <= b.lamax && a.longitude >= b.lomin && a.longitude <= b.lomax;

export const demoProvider: TrackingProvider = {
  info: { name: 'FLYAWAY Demo (synthetic)', attribution: 'Synthetic demo data — not real aircraft', url: '', demo: true },
  allowedHosts: [],
  async inBounds(b) { const now = Date.now(); return { aircraft: synth(now).filter((a) => inside(a, b)), providerTime: new Date(now).toISOString(), discarded: 0 }; },
  async byIcao24() { return { aircraft: [], providerTime: new Date().toISOString(), discarded: 0 }; },
  async byCallsign(cs) { const now = Date.now(); return { aircraft: synth(now).filter((a) => cs.includes(a.callsign!)), providerTime: new Date(now).toISOString(), discarded: 0 }; },
};
