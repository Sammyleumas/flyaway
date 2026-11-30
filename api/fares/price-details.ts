import { priceDetailsHandler } from '../../server/fares/handlers.ts';
export const GET = (req: Request) => priceDetailsHandler(req);
