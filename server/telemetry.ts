// FLYAWAY — server-side request telemetry.
// Every API route is wrapped by withTelemetry(): one structured, redacted event per request is written to
// the runtime log (Vercel function logs) and kept in a bounded in-memory buffer for the admin dashboard.
// The buffer is PER SERVERLESS INSTANCE and is lost when the instance is recycled — it is not historical storage.
import { randomUUID } from 'node:crypto';

export type Provider = 'oag' | 'ignav' | 'opensky' | 'demo' | 'internal' | 'frontend';
export type Kind = 'flight-search' | 'flight-details' | 'fare-search' | 'fare-details' | 'airports' | 'tracking' | 'cron' | 'frontend-error' | 'other';
export type Source = 'user' | 'alert-check' | 'saved-check' | 'probe' | 'cron';

export interface ApiEvent {
  id: string; ts: number; provider: Provider; route: string; kind: Kind; source: Source;
  status: number; ok: boolean; durationMs: number; errorCategory: string | null; cache: 'HIT' | 'MISS' | null;
  /** Aggregate-friendly search attributes only — no names, emails, IPs or passenger details. */
  search?: { origin?: string; destination?: string; date?: string; trip?: 'oneway' | 'return'; cabin?: string; pax?: number; carrier?: string };
  results?: number | null;
  stale?: number;
  message?: string; component?: string;
}

const MAX = Number(process.env.TELEMETRY_BUFFER_SIZE ?? 10_000);
const buffer: ApiEvent[] = [];
export const instanceStartedAt = Date.now();
export const instanceId = randomUUID().slice(0, 8);

// ---------- redaction ----------
const SECRET_ENV = ['OAG_API_KEY', 'IGNAV_API_KEY', 'OPENSKY_CLIENT_SECRET', 'OPENSKY_CLIENT_ID', 'ADMIN_API_TOKEN', 'CRON_SECRET'];
export function redact(text: string): string {
  let out = text;
  for (const k of SECRET_ENV) { const v = process.env[k]; if (v && v.length >= 6) out = out.split(v).join('[REDACTED]'); }
  return out
    .replace(/ignav_[A-Za-z0-9_-]{6,}/g, '[REDACTED]')
    .replace(/\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]+/gi, '$1 [REDACTED]')
    .replace(/(subscription-key|x-api-key|api[_-]?key|access[_-]?token|token|secret|password)(["'\s:=]+)(?!\[REDACTED\])[^\s"',;&]+/gi, '$1$2[REDACTED]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]')
    .slice(0, 500);
}

export function record(e: Omit<ApiEvent, 'id' | 'ts'> & { id?: string; ts?: number }): ApiEvent {
  const ev: ApiEvent = { ...e, id: e.id ?? randomUUID(), ts: e.ts ?? Date.now(), ...(e.message ? { message: redact(e.message) } : {}) };
  buffer.push(ev);
  if (buffer.length > MAX) buffer.splice(0, buffer.length - MAX);
  try { console.log(redact(JSON.stringify({ evt: 'api_request', instance: instanceId, ...ev }))); } catch { /* never break a request for logging */ }
  return ev;
}
export const events = (): readonly ApiEvent[] => buffer;
export function _resetTelemetry() { buffer.length = 0; }

// ---------- request wrapper ----------
const up = (v: string | null) => (v ? v.trim().toUpperCase().slice(0, 4) : undefined);
function searchMeta(u: URL): ApiEvent['search'] | undefined {
  const q = u.searchParams;
  const origin = up(q.get('origin') ?? q.get('from')), destination = up(q.get('destination') ?? q.get('to'));
  const carrier = up(q.get('carrier')) ?? (q.get('flight') ? up(q.get('flight')!.replace(/\d.*$/, '')) : undefined);
  if (!origin && !destination && !carrier) return undefined;
  const pax = ['adults', 'children', 'infantsInSeat', 'infantsOnLap'].reduce((s, k) => s + (Number(q.get(k)) || 0), 0) || (q.get('adults') === null ? undefined : 0);
  const iata = (x?: string) => (x && /^[A-Z]{3}$/.test(x) ? x : undefined);
  return {
    origin: iata(origin), destination: iata(destination), carrier: carrier && /^[A-Z0-9]{2,3}$/.test(carrier) ? carrier : undefined,
    date: /^\d{4}-\d{2}-\d{2}$/.test(q.get('date') ?? '') ? q.get('date')! : undefined,
    trip: q.get('return') ? 'return' : origin ? 'oneway' : undefined, cabin: q.get('cabin') ?? undefined, pax: pax || undefined,
  };
}

function countResults(b: Record<string, unknown>): number | null {
  for (const k of ['offers', 'flights', 'aircraft', 'matches', 'airports', 'links', 'points']) if (Array.isArray(b[k])) return (b[k] as unknown[]).length;
  if (b.flight) return 1;
  if (b.aircraft && typeof b.aircraft === 'object') return 1;
  return null;
}

export interface RouteMeta { provider: Provider; route: string; kind: Kind }

/** Wraps a route handler: correlation id header, timing, outcome classification, redacted structured log. */
export function withTelemetry(meta: RouteMeta, handler: (req: Request) => Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    const id = randomUUID();
    const t0 = performance.now();
    let res: Response;
    try { res = await handler(req); }
    catch {
      record({ id, provider: meta.provider, route: meta.route, kind: meta.kind, source: 'user', status: 500, ok: false, durationMs: Math.round(performance.now() - t0), errorCategory: 'unexpected_server_error', cache: null });
      return new Response(JSON.stringify({ error: 'Unexpected server error', code: 'upstream_error', correlationId: id }), { status: 500, headers: { 'Content-Type': 'application/json', 'X-Correlation-Id': id } });
    }
    const durationMs = Math.round(performance.now() - t0);
    let body: Record<string, unknown> = {};
    if ((res.headers.get('content-type') ?? '').includes('json')) { try { body = await res.clone().json(); } catch { /* non-JSON */ } }
    const u = new URL(req.url);
    const src = req.headers.get('x-flyaway-source');
    const source: Source = src === 'alert-check' || src === 'saved-check' ? src : meta.kind === 'cron' ? 'cron' : 'user';
    const provider: Provider = meta.provider === 'opensky' && (body.provider as { demo?: boolean } | undefined)?.demo ? 'demo' : meta.provider;
    let stale: number | undefined;
    if (meta.kind === 'tracking' && Array.isArray(body.aircraft)) {
      const now = Date.now();
      stale = (body.aircraft as { lastUpdated?: string | null }[]).filter((a) => !a.lastUpdated || now - Date.parse(a.lastUpdated) > 900_000).length;
    }
    record({
      id, provider, route: meta.route, kind: meta.kind, source, status: res.status, ok: res.ok, durationMs,
      errorCategory: res.ok ? null : typeof body.code === 'string' ? body.code : `http_${res.status}`,
      cache: (res.headers.get('x-flyaway-cache') as 'HIT' | 'MISS' | null) ?? null,
      search: searchMeta(u), results: res.ok ? countResults(body) : null, ...(stale !== undefined ? { stale } : {}),
    });
    const headers = new Headers(res.headers); headers.set('X-Correlation-Id', id);
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  };
}
