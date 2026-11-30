// Admin authorization (server-side). FLYAWAY has no user-account system yet, so admin access uses a single
// high-entropy bearer token (ADMIN_API_TOKEN) kept in Vercel env vars. This is a DEVELOPMENT/OPERATOR
// control, not a production identity system: admin endpoints are disabled when the token is unset and are
// refused on Vercel production deployments unless ADMIN_ALLOW_PRODUCTION=true is set deliberately.
import { createHash, timingSafeEqual } from 'node:crypto';
import { fail } from '../oag.ts';
import { clientIp, rateLimit } from '../rateLimit.ts';

const h = (s: string) => createHash('sha256').update(s).digest();

export function adminGuard(req: Request): Response | null {
  const token = process.env.ADMIN_API_TOKEN;
  if (!token || token.length < 24) return fail({ error: 'Not found', code: 'not_found' }, 404); // admin disabled
  if (process.env.VERCEL_ENV === 'production' && process.env.ADMIN_ALLOW_PRODUCTION !== 'true')
    return fail({ error: 'Admin is disabled on production until a real identity provider is configured (see README).', code: 'unauthorized' }, 403);
  const got = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!got || !timingSafeEqual(h(got), h(token))) {
    const rl = rateLimit(`admin-fail:${clientIp(req)}`, 5); // brute-force protection
    if (!rl.ok) return fail({ error: 'Too many attempts', code: 'rate_limited' }, 429, { 'Retry-After': String(rl.retryAfter) });
    return fail({ error: 'Unauthorized', code: 'unauthorized' }, 401, { 'WWW-Authenticate': 'Bearer' });
  }
  return null;
}
