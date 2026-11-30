import { aircraftHandler } from '../../server/tracking/handlers.ts';
export const GET = (req: Request) => aircraftHandler(req);
