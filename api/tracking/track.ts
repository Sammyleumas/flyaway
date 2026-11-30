import { trackHandler } from '../../server/tracking/handlers.ts';
export const GET = (req: Request) => trackHandler(req);
