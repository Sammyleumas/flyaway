// /api/flight — wrapped with request telemetry (correlation id, timing, redacted structured log).
import { detailHandler } from '../server/handlers.ts';
import { withTelemetry } from '../server/telemetry.ts';
export const GET = withTelemetry({ provider: 'oag', route: '/api/flight', kind: 'flight-details' }, (req) => detailHandler(req));
