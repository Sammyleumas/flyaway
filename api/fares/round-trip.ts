import { roundTripHandler } from '../../server/fares/handlers.ts';
export const GET = (req: Request) => roundTripHandler(req);
