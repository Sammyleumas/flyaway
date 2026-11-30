// GET /api/admin/probe — requires Authorization: Bearer $ADMIN_API_TOKEN (checked server-side).
import { adminProbe } from '../../server/admin/handlers.ts';
export const GET = (req: Request) => adminProbe(req);
