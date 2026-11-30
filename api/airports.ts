import { airportsHandler } from '../server/fares/handlers.ts';
export const GET = (req: Request) => airportsHandler(req);
