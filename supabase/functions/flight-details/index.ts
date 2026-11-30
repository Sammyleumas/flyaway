// POST /functions/v1/flight-details
// Body: { date: 'YYYY-MM-DD', key: '<ScheduleInstanceKey>' }
// Calls OAG GET /flight-instances/{DepartureDate}/{ScheduleInstanceKey}
import { isValidDate, normalizeFlight, normalizePage, OAG_BASE } from '../_shared/flight.ts';
import { adminClient, callerId, corsHeaders, fail, json, logUsage, mapUpstreamError, oagGet } from '../_shared/oag.ts';

const KEY_RE = /^[A-Za-z0-9._~-]{1,200}$/;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return fail({ error: 'Use POST', code: 'bad_request' }, 405);
  let body: { date?: string; key?: string };
  try { body = await req.json(); } catch { return fail({ error: 'Invalid JSON body', code: 'bad_request' }, 400); }
  const { date, key } = body;
  if (!date || !isValidDate(date)) return fail({ error: 'date must be YYYY-MM-DD', code: 'bad_request' }, 400);
  if (!key || !KEY_RE.test(key)) return fail({ error: 'Invalid schedule instance key', code: 'bad_request' }, 400);

  const url = `${OAG_BASE}${date}/${encodeURIComponent(key)}?${new URLSearchParams({ Content: 'Status', CodeType: 'IATA', version: 'v2' })}`;
  const admin = adminClient();
  const userId = await callerId(req, admin);
  const r = await oagGet(url);
  if ('code' in r) {
    await logUsage(admin, { endpoint: 'flight-instances/{date}/{key}', status_code: null, latency_ms: null, user_id: userId, error_code: r.code });
    return fail(r, r.code === 'not_configured' ? 503 : 502);
  }
  if (!r.ok) {
    const { err, status } = mapUpstreamError(r);
    await logUsage(admin, { endpoint: 'flight-instances/{date}/{key}', status_code: r.status, latency_ms: r.latencyMs, user_id: userId, error_code: err.code });
    return fail(err, status);
  }
  await logUsage(admin, { endpoint: 'flight-instances/{date}/{key}', status_code: r.status, latency_ms: r.latencyMs, user_id: userId });
  // The single-instance endpoint may return either an envelope with data[] or a bare record.
  let flight = null;
  try { flight = normalizePage(r.body).flights[0] ?? null; } catch { flight = normalizeFlight(r.body); }
  if (!flight) return fail({ error: 'OAG returned an unexpected response shape', code: 'invalid_response' }, 502);
  return json({ flight, source: 'oag', fetchedAt: new Date().toISOString() });
});
