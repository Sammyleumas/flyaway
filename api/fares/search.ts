// /api/fares/search — wrapped with request telemetry (correlation id, timing, redacted structured log).
import { fareSearchHandler } from '../../server/fares/handlers.ts';
import { withTelemetry } from '../../server/telemetry.ts';
export const GET = withTelemetry({ provider: 'ignav', route: '/api/fares/search', kind: 'fare-search' }, (req) => fareSearchHandler(req));
