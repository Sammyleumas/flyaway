import { oneWayHandler } from '../../server/fares/handlers.ts';
export const GET = (req: Request) => oneWayHandler(req);
