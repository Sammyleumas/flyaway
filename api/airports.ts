// /api/airports — wrapped with request telemetry (correlation id, timing, redacted structured log).
import { airportsHandler } from '../server/fares/handlers.ts';
import { withTelemetry } from '../server/telemetry.ts';
export const GET = withTelemetry({ provider: 'ignav', route: '/api/airports', kind: 'airports' }, (req) => airportsHandler(req));
