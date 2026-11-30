// Legacy alias of /api/flights/details.
import { detailHandler } from '../server/handlers.ts';
export const GET = (req: Request) => detailHandler(req);
