// /api/tracking/aircraft/:icao24 — wrapped with request telemetry (correlation id, timing, redacted structured log).
import { aircraftByIdHandler } from '../../../server/tracking/handlers.ts';
import { withTelemetry } from '../../../server/telemetry.ts';
export const GET = withTelemetry({ provider: 'opensky', route: '/api/tracking/aircraft/:icao24', kind: 'tracking' }, (req) => aircraftByIdHandler(req));
