import { priceAlertCron } from '../../server/monitor/cronHandler.ts';
export const GET = (req: Request) => priceAlertCron(req);
