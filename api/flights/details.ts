// GET /api/flights/details?date=YYYY-MM-DD&key=<ScheduleInstanceKey>
import { detailHandler } from '../../server/handlers.ts';
export const GET = (req: Request) => detailHandler(req);
