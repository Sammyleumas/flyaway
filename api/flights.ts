import { searchHandler } from '../server/handlers.ts';
export const GET = (req: Request) => searchHandler(req);
