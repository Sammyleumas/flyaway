// Legacy alias of /api/flights/search (kept so existing links and clients keep working).
import { searchHandler } from '../server/handlers.ts';
export const GET = (req: Request) => searchHandler(req);
