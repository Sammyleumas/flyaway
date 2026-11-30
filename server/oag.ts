// FLYAWAY — server-only OAG client for Vercel Functions.
// OAG_API_KEY is read from Vercel environment variables and is never sent to the browser.
import type { ApiError } from '../shared/flight.ts';

export interface OagResult { ok: boolean; status: number; body: unknown; latencyMs: number; retryAfter?: string }

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff', ...headers },
  });
}
export const fail = (e: ApiError, status: number, headers: Record<string, string> = {}) =>
  json(e, status, { 'Cache-Control': 'no-store', ...headers });

export async function oagGet(url: string, fetchImpl: typeof fetch = fetch): Promise<OagResult | ApiError> {
  const key = process.env.OAG_API_KEY;
  if (!key) return { error: 'OAG API key is not configured on the server (OAG_API_KEY)', code: 'not_configured' };
  const started = Date.now();
  let res: Response;
  try {
    res = await fetchImpl(url, {
      headers: { 'Subscription-Key': key, 'Cache-Control': 'no-cache', Accept: 'application/json' },
      signal: AbortSignal.timeout(20_000),
    });
  } catch (err) {
    return { error: 'OAG service is unreachable', code: 'upstream_unavailable', detail: String(err) };
  }
  const text = await res.text();
  let body: unknown = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = { raw: text.slice(0, 300) }; }
  return { ok: res.ok, status: res.status, body, latencyMs: Date.now() - started, retryAfter: res.headers.get('Retry-After') ?? undefined };
}

export function mapUpstreamError(r: OagResult): { err: ApiError; status: number } {
  // Never echo the raw upstream body: it could contain request details. Keep a short message only.
  const msg = typeof r.body === 'object' && r.body && 'message' in r.body ? String((r.body as { message: unknown }).message).slice(0, 200) : undefined;
  if (r.status === 401 || r.status === 403)
    return { err: { error: 'OAG rejected the subscription key, or this subscription does not include this endpoint', code: 'unauthorized', status: r.status, detail: msg }, status: 502 };
  if (r.status === 429) return { err: { error: 'OAG rate limit reached — try again shortly', code: 'rate_limited', status: 429, detail: msg }, status: 429 };
  if (r.status === 404) return { err: { error: 'No matching flight found', code: 'not_found', status: 404, detail: msg }, status: 404 };
  if (r.status === 400) return { err: { error: 'OAG rejected the query parameters', code: 'bad_request', status: 400, detail: msg }, status: 400 };
  return { err: { error: `OAG returned HTTP ${r.status}`, code: 'upstream_error', status: r.status, detail: msg }, status: 502 };
}

/** Structured log line (visible in Vercel runtime logs). This replaces a usage-log table. */
export function logUsage(entry: Record<string, unknown>) {
  console.log(JSON.stringify({ evt: 'oag_call', at: new Date().toISOString(), ...entry }));
}
