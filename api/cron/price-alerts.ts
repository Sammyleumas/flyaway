// /api/cron/price-alerts — wrapped with request telemetry (correlation id, timing, redacted structured log).
import { priceAlertCron } from '../../server/monitor/cronHandler.ts';
import { withTelemetry } from '../../server/telemetry.ts';
export const GET = withTelemetry({ provider: 'ignav', route: '/api/cron/price-alerts', kind: 'cron' }, (req) => priceAlertCron(req));
