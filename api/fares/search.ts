import { fareSearchHandler } from '../../server/fares/handlers.ts';
export const GET = (req: Request) => fareSearchHandler(req);
