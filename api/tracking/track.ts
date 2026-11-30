// /api/tracking/track — wrapped with request telemetry (correlation id, timing, redacted structured log).
import { trackHandler } from '../../server/tracking/handlers.ts';
import { withTelemetry } from '../../server/telemetry.ts';
export const GET = withTelemetry({ provider: 'opensky', route: '/api/tracking/track', kind: 'tracking' }, (req) => trackHandler(req));
