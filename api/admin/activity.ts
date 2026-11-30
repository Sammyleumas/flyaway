// GET /api/admin/activity — requires Authorization: Bearer $ADMIN_API_TOKEN (checked server-side).
import { adminActivity } from '../../server/admin/handlers.ts';
export const GET = (req: Request) => adminActivity(req);
