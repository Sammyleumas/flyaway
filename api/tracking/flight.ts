// /api/tracking/flight — wrapped with request telemetry (correlation id, timing, redacted structured log).
import { flightHandler } from '../../server/tracking/handlers.ts';
import { withTelemetry } from '../../server/telemetry.ts';
export const GET = withTelemetry({ provider: 'opensky', route: '/api/tracking/flight', kind: 'tracking' }, (req) => flightHandler(req));
