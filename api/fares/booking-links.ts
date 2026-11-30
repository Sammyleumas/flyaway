// /api/fares/booking-links — wrapped with request telemetry (correlation id, timing, redacted structured log).
import { bookingLinksHandler } from '../../server/fares/handlers.ts';
import { withTelemetry } from '../../server/telemetry.ts';
export const GET = withTelemetry({ provider: 'ignav', route: '/api/fares/booking-links', kind: 'fare-details' }, (req) => bookingLinksHandler(req));
