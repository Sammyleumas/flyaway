// GET /api/flights/search — FLYAWAY flight search (proxies OAG Flight Info API v2; key stays server-side).
import { searchHandler } from '../../server/handlers.ts';
export const GET = (req: Request) => searchHandler(req);
