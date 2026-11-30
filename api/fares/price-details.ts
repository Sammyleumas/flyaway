// /api/fares/price-details — wrapped with request telemetry (correlation id, timing, redacted structured log).
import { priceDetailsHandler } from '../../server/fares/handlers.ts';
import { withTelemetry } from '../../server/telemetry.ts';
export const GET = withTelemetry({ provider: 'ignav', route: '/api/fares/price-details', kind: 'fare-details' }, (req) => priceDetailsHandler(req));
