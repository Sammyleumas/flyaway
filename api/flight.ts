import { detailHandler } from '../server/handlers.ts';
export const GET = (req: Request) => detailHandler(req);
