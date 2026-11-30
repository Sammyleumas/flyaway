// /api/tracking/aircraft — wrapped with request telemetry (correlation id, timing, redacted structured log).
import { aircraftHandler } from '../../server/tracking/handlers.ts';
import { withTelemetry } from '../../server/telemetry.ts';
export const GET = withTelemetry({ provider: 'opensky', route: '/api/tracking/aircraft', kind: 'tracking' }, (req) => aircraftHandler(req));
