// /api/fares/one-way — wrapped with request telemetry (correlation id, timing, redacted structured log).
import { oneWayHandler } from '../../server/fares/handlers.ts';
import { withTelemetry } from '../../server/telemetry.ts';
export const GET = withTelemetry({ provider: 'ignav', route: '/api/fares/one-way', kind: 'fare-search' }, (req) => oneWayHandler(req));
