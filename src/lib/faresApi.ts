import type { BookingLinksResponse, FareSearchResponse } from '../../shared/fares.ts';
import { FlyawayApiError } from './api';

async function get<T>(path: string, params: Record<string, string | number | undefined>, headers: Record<string, string> = {}): Promise<T> {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '' && !(v === 0 && k !== 'maxStops')) q.set(k, String(v));
  let res: Response;
  try { res = await fetch(`${path}?${q}`, { headers: { Accept: 'application/json', ...headers } }); }
  catch { throw new FlyawayApiError({ error: "We couldn't connect to the fare service.", code: 'upstream_unavailable' }); }
  if (!(res.headers.get('content-type') ?? '').includes('application/json'))
    throw new FlyawayApiError({ error: `Fare API not available at ${path} (HTTP ${res.status}).`, code: 'upstream_unavailable', status: res.status });
  const body = await res.json();
  if (!res.ok) throw new FlyawayApiError(body);
  return body as T;
}

export interface FareParams { origin: string; destination: string; date: string; ret?: string; adults: number; children?: number; infantsInSeat?: number; infantsOnLap?: number; cabin: string; maxStops?: 0 | 1 | 2 }

// Identical concurrent searches (e.g. StrictMode double-mount, double clicks) share one request.
const inflight = new Map<string, Promise<FareSearchResponse>>();
/** source 'alert-check' marks automated monitoring requests (counted separately in admin monitoring). */
export function searchFares(p: FareParams, source: 'user' | 'alert-check' | 'saved-check' = 'user'): Promise<FareSearchResponse> {
  const params = { origin: p.origin, destination: p.destination, date: p.date, return: p.ret, adults: p.adults, children: p.children, infantsInSeat: p.infantsInSeat, infantsOnLap: p.infantsOnLap, cabin: p.cabin, maxStops: p.maxStops };
  const key = JSON.stringify(params) + source;
  const existing = inflight.get(key); if (existing) return existing;
  const req = get<FareSearchResponse>(p.ret ? '/api/fares/round-trip' : '/api/fares/one-way', params, source === 'user' ? {} : { 'X-Flyaway-Source': source }).finally(() => inflight.delete(key));
  inflight.set(key, req);
  return req;
}
/** Re-confirms an offer with the provider and returns booking options (Ignav booking-links). */
export const getBookingLinks = (id: string) => get<BookingLinksResponse>('/api/fares/price-details', { id });
