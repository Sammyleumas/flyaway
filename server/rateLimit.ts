// Best-effort, per-instance sliding-window rate limiter.
// Vercel may run several function instances, so this is a first line of defence only.
// A globally consistent limit needs a shared store (e.g. Vercel Firewall rate-limit rules or Upstash Redis).
const WINDOW_MS = 60_000;
const hits = new Map<string, number[]>();

export function clientIp(req: Request): string {
  return req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown';
}

export function rateLimit(key: string, limit = Number(process.env.RATE_LIMIT_PER_MINUTE ?? 30), now = Date.now()) {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return { ok: false as const, retryAfter: Math.ceil((WINDOW_MS - (now - recent[0])) / 1000) };
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < WINDOW_MS)) hits.delete(k);
  return { ok: true as const, remaining: limit - recent.length };
}

export function _resetRateLimit() { hits.clear(); }
