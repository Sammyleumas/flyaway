import { flightHandler } from '../../server/tracking/handlers.ts';
export const GET = (req: Request) => flightHandler(req);
