// GET /api/admin/overview — requires Authorization: Bearer $ADMIN_API_TOKEN (checked server-side).
import { adminOverview } from '../../server/admin/handlers.ts';
export const GET = (req: Request) => adminOverview(req);
