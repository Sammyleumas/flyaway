// /api/fares/round-trip — wrapped with request telemetry (correlation id, timing, redacted structured log).
import { roundTripHandler } from '../../server/fares/handlers.ts';
import { withTelemetry } from '../../server/telemetry.ts';
export const GET = withTelemetry({ provider: 'ignav', route: '/api/fares/round-trip', kind: 'fare-search' }, (req) => roundTripHandler(req));
