// GET /api/admin/config — requires Authorization: Bearer $ADMIN_API_TOKEN (checked server-side).
import { adminConfig } from '../../server/admin/handlers.ts';
export const GET = (req: Request) => adminConfig(req);
