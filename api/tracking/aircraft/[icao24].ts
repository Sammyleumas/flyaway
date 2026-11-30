// GET /api/tracking/aircraft/:icao24
import { aircraftByIdHandler } from '../../../server/tracking/handlers.ts';
export const GET = (req: Request) => aircraftByIdHandler(req);
