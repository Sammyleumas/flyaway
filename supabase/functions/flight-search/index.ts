// POST /functions/v1/flight-search
// Body: { from?, to?, date, carrier?, flightNumber?, limit?, cursor? }
// cursor = paging.next URL returned by a previous call (validated to point at api.oag.com).
import { buildSearchParams, isSafeOagCursor, normalizePage, OAG_BASE, validateSearch, type SearchInput } from '../_shared/flight.ts';
import { adminClient, callerId, corsHeaders, fail, json, logUsage, mapUpstreamError, oagGet } from '../_shared/oag.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return fail({ error: 'Use POST', code: 'bad_request' }, 405);

  let body: SearchInput & { cursor?: string };
  try { body = await req.json(); } catch { return fail({ error: 'Invalid JSON body', code: 'bad_request' }, 400); }

  const input: SearchInput = {
    from: body.from?.trim().toUpperCase() || undefined,
    to: body.to?.trim().toUpperCase() || undefined,
    date: body.date?.trim(),
    carrier: body.carrier?.trim().toUpperCase() || undefined,
    flightNumber: body.flightNumber?.trim().toUpperCase() || undefined,
    limit: body.limit,
  };

  let url: string;
  if (body.cursor) {
    if (!isSafeOagCursor(body.cursor)) return fail({ error: 'Invalid cursor', code: 'bad_request' }, 400);
    url = body.cursor;
  } else {
    const invalid = validateSearch(input);
    if (invalid) return fail({ error: invalid, code: 'bad_request' }, 400);
    url = `${OAG_BASE}?${buildSearchParams(input).toString()}`;
  }

  const admin = adminClient();
  const userId = await callerId(req, admin);
  const query = { ...input, page: body.cursor ? 'next' : 'first' };

  const r = await oagGet(url);
  if ('code' in r) {
    await logUsage(admin, { endpoint: 'flight-instances', status_code: null, latency_ms: null, user_id: userId, error_code: r.code, query });
    return fail(r, r.code === 'not_configured' ? 503 : 502);
  }
  if (!r.ok) {
    const { err, status } = mapUpstreamError(r);
    await logUsage(admin, { endpoint: 'flight-instances', status_code: r.status, latency_ms: r.latencyMs, user_id: userId, error_code: err.code, query });
    return fail(err, status, r.retryAfter ? { 'Retry-After': r.retryAfter } : {});
  }

  try {
    const page = normalizePage(r.body);
    await logUsage(admin, { endpoint: 'flight-instances', status_code: r.status, latency_ms: r.latencyMs, user_id: userId, query: { ...query, results: page.count } });
    if (userId && admin && !body.cursor) {
      await admin.from('flight_searches').insert({
        user_id: userId, origin_iata: input.from ?? null, destination_iata: input.to ?? null,
        departure_date: input.date, carrier_iata: input.carrier ?? null, flight_number: input.flightNumber ?? null, result_count: page.count,
      });
    }
    return json(page, 200, { 'Cache-Control': 'private, max-age=60' });
  } catch (e) {
    await logUsage(admin, { endpoint: 'flight-instances', status_code: r.status, latency_ms: r.latencyMs, user_id: userId, error_code: 'invalid_response', query });
    return fail({ error: 'OAG returned an unexpected response shape', code: 'invalid_response', detail: String(e) }, 502);
  }
});
