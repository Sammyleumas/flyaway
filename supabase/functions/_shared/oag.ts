// FLYAWAY — server-side OAG client for Supabase Edge Functions (Deno).
// The subscription key is read from the OAG_SUBSCRIPTION_KEY secret and never leaves the server.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import type { ApiError } from './flight.ts';

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function json(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json', ...extra } });
}

export function fail(e: ApiError, status: number, extra: Record<string, string> = {}) {
  return json(e, status, extra);
}

export function adminClient(): SupabaseClient | null {
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  return url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
}

/** Resolve the calling user (if any) from the bearer token. */
export async function callerId(req: Request, admin: SupabaseClient | null): Promise<string | null> {
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!admin || !token) return null;
  const { data } = await admin.auth.getUser(token);
  return data.user?.id ?? null;
}

export interface OagResult {
  ok: boolean;
  status: number;
  body: unknown;
  latencyMs: number;
  retryAfter?: string;
}

export async function oagGet(url: string): Promise<OagResult | ApiError> {
  const key = Deno.env.get('OAG_SUBSCRIPTION_KEY');
  if (!key) return { error: 'OAG API key is not configured on the server', code: 'not_configured' };
  const started = Date.now();
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { 'Subscription-Key': key, 'Cache-Control': 'no-cache', Accept: 'application/json' },
      signal: AbortSignal.timeout(20_000),
    });
  } catch (err) {
    return { error: 'OAG service is unreachable', code: 'upstream_unavailable', detail: String(err) };
  }
  const latencyMs = Date.now() - started;
  const text = await res.text();
  let body: unknown = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = { raw: text.slice(0, 500) }; }
  return { ok: res.ok, status: res.status, body, latencyMs, retryAfter: res.headers.get('Retry-After') ?? undefined };
}

export function mapUpstreamError(r: OagResult): { err: ApiError; status: number } {
  const detail = typeof r.body === 'object' && r.body ? JSON.stringify(r.body).slice(0, 400) : undefined;
  if (r.status === 401 || r.status === 403)
    return { err: { error: 'OAG rejected the subscription key or this subscription does not include this endpoint', code: 'unauthorized', status: r.status, detail }, status: 502 };
  if (r.status === 429) return { err: { error: 'OAG rate limit reached — try again shortly', code: 'rate_limited', status: 429, detail }, status: 429 };
  if (r.status === 404) return { err: { error: 'No matching flight found', code: 'not_found', status: 404, detail }, status: 404 };
  if (r.status === 400) return { err: { error: 'OAG rejected the query parameters', code: 'bad_request', status: 400, detail }, status: 400 };
  return { err: { error: `OAG returned HTTP ${r.status}`, code: 'upstream_error', status: r.status, detail }, status: 502 };
}

export async function logUsage(
  admin: SupabaseClient | null,
  row: { endpoint: string; status_code: number | null; latency_ms: number | null; user_id: string | null; error_code?: string; query?: Record<string, unknown> },
) {
  if (!admin) return;
  const { error } = await admin.from('api_usage_logs').insert({ provider: 'oag', ...row });
  if (error) console.error('api_usage_logs insert failed', error.message);
}
