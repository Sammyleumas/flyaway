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
      signal: AbortSignal.timeout(Number(process.env.OAG_TIMEOUT_MS ?? 15_000)),
    });
  } catch (err) {
    // Never forward err details: they can include the request URL.
    const timedOut = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
    return timedOut
      ? { error: "The flight data service didn't respond in time", code: 'timeout' }
      : { error: "We couldn't connect to the flight data service.", code: 'upstream_unavailable' };
  }
  const text = await res.text();
  let body: unknown = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = { raw: text.slice(0, 300) }; }
  return { ok: res.ok, status: res.status, body, latencyMs: Date.now() - started, retryAfter: res.headers.get('Retry-After') ?? undefined };
}

/** Map an upstream failure to a safe, predictable error. Upstream bodies and headers are never forwarded. */
export function mapUpstreamError(r: OagResult): { err: ApiError; status: number } {
  if (r.status === 401 || r.status === 403)
    // 401 = bad key; 403 = key valid but subscription expired or lacks this product/operation.
    return { err: { error: 'Flight data service authentication failed.', code: 'unauthorized', status: r.status }, status: 502 };
  if (r.status === 429) return { err: { error: 'Flight search is temporarily limited. Please try again shortly.', code: 'rate_limited', status: 429 }, status: 429 };
  if (r.status === 404) return { err: { error: 'No matching flights were returned for your search.', code: 'not_found', status: 404 }, status: 404 };
  if (r.status === 400) return { err: { error: 'The flight data service rejected the search parameters.', code: 'bad_request', status: 400 }, status: 400 };
  return { err: { error: 'The flight data service returned an error.', code: 'upstream_error', status: r.status }, status: 502 };
}

/** Structured log line (visible in Vercel runtime logs). This replaces a usage-log table. */
export function logUsage(entry: Record<string, unknown>) {
  console.log(JSON.stringify({ evt: 'oag_call', at: new Date().toISOString(), ...entry }));
}
