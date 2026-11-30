import { createHash, timingSafeEqual } from 'node:crypto';
import { fail, json } from '../oag.ts';
import { configuredAlertStore, runPriceMonitor, type AlertStore } from './priceMonitor.ts';

const digest = (s: string) => createHash('sha256').update(s).digest();
export function bearerMatches(req: Request, secret: string | undefined): boolean {
  if (!secret || secret.length < 16) return false;
  const got = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  return timingSafeEqual(digest(got), digest(secret));
}

/** GET /api/cron/price-alerts — invoked by Vercel Cron with `Authorization: Bearer $CRON_SECRET`. */
export async function priceAlertCron(req: Request, store: AlertStore | null = configuredAlertStore(), fetchImpl?: typeof fetch): Promise<Response> {
  if (!bearerMatches(req, process.env.CRON_SECRET)) return fail({ error: 'Unauthorized', code: 'unauthorized' }, 401);
  if (!store) return fail({ error: 'Scheduled price monitoring requires shared alert storage, which is not configured. Guest alerts are checked in the browser while FLYAWAY is open.', code: 'not_configured' }, 501);
  const summary = await runPriceMonitor(store, { fetchImpl });
  console.log(JSON.stringify({ evt: 'price_monitor_run', ...summary }));
  return json(summary, 200, { 'Cache-Control': 'no-store' });
}
