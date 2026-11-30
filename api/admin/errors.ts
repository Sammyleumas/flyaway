// GET /api/admin/errors — requires Authorization: Bearer $ADMIN_API_TOKEN (checked server-side).
import { adminErrors } from '../../server/admin/handlers.ts';
export const GET = (req: Request) => adminErrors(req);
