import { telemetryIntake } from '../server/admin/handlers.ts';
export const POST = (req: Request) => telemetryIntake(req);
