// GET /api/flights/status?date=YYYY-MM-DD&key=<ScheduleInstanceKey> — manual refresh (short cache).
import { statusHandler } from '../../server/handlers.ts';
export const GET = (req: Request) => statusHandler(req);
