import type { BookingLinksResponse, FareSearchResponse } from '../../shared/fares.ts';
import { FlyawayApiError } from './api';

async function get<T>(path: string, params: Record<string, string | number | undefined>): Promise<T> {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') q.set(k, String(v));
  let res: Response;
  try { res = await fetch(`${path}?${q}`, { headers: { Accept: 'application/json' } }); }
  catch { throw new FlyawayApiError({ error: "We couldn't connect to the fare service.", code: 'upstream_unavailable' }); }
  if (!(res.headers.get('content-type') ?? '').includes('application/json'))
    throw new FlyawayApiError({ error: `Fare API not available at ${path} (HTTP ${res.status}).`, code: 'upstream_unavailable', status: res.status });
  const body = await res.json();
  if (!res.ok) throw new FlyawayApiError(body);
  return body as T;
}

export const searchFares = (p: { origin: string; destination: string; date: string; ret?: string; adults: number; cabin: string; maxStops?: number }) =>
  get<FareSearchResponse>('/api/fares/search', { origin: p.origin, destination: p.destination, date: p.date, return: p.ret, adults: p.adults, cabin: p.cabin, maxStops: p.maxStops });
export const getBookingLinks = (id: string) => get<BookingLinksResponse>('/api/fares/booking-links', { id });
