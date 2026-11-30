// /api/flights/search — wrapped with request telemetry (correlation id, timing, redacted structured log).
import { searchHandler } from '../../server/handlers.ts';
import { withTelemetry } from '../../server/telemetry.ts';
export const GET = withTelemetry({ provider: 'oag', route: '/api/flights/search', kind: 'flight-search' }, (req) => searchHandler(req));
