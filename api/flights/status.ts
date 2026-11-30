// /api/flights/status — wrapped with request telemetry (correlation id, timing, redacted structured log).
import { statusHandler } from '../../server/handlers.ts';
import { withTelemetry } from '../../server/telemetry.ts';
export const GET = withTelemetry({ provider: 'oag', route: '/api/flights/status', kind: 'flight-details' }, (req) => statusHandler(req));
