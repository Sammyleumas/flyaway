// Browser client for FLYAWAY's Vercel Functions. No API keys live here.
import type { ApiError, Flight, FlightPage, SearchInput } from '../../shared/flight.ts';
import type { FlightStatus } from '../../shared/status.ts';

export class FlyawayApiError extends Error {
  constructor(public info: ApiError) { super(info.error); }
}

async function get<T>(path: string, params: Record<string, string | number | undefined>): Promise<T> {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') q.set(k, String(v));
  let res: Response;
  try {
    res = await fetch(`${path}?${q}`, { headers: { Accept: 'application/json' } });
  } catch {
    throw new FlyawayApiError({ error: "We couldn't connect to the flight data service.", code: 'upstream_unavailable' });
  }
  const type = res.headers.get('content-type') ?? '';
  if (!type.includes('application/json')) {
    // e.g. running `vite` without the API routes, or a platform error page.
    throw new FlyawayApiError({ error: `FLYAWAY API is not available at ${path} (HTTP ${res.status}). Run with \`vercel dev\` or deploy to Vercel.`, code: 'upstream_unavailable', status: res.status });
  }
  const body = await res.json();
  if (!res.ok) throw new FlyawayApiError(body as ApiError);
  return body as T;
}

/** Search flights. Route searches map from/to → origin/destination; pagination passes OAG's opaque `next` URL back as `cursor`. */
export const searchFlights = (input: SearchInput & { cursor?: string }) =>
  get<FlightPage>('/api/flights/search', input.cursor
    ? { cursor: input.cursor }
    : { origin: input.from, destination: input.to, date: input.date, carrier: input.carrier, flightNumber: input.flightNumber, limit: input.limit });
export interface FlightDetailPayload { flight: Flight; status: FlightStatus; source: 'oag'; fetchedAt: string }

/** Full flight record (normal cache). */
export const getFlight = (date: string, key: string) =>
  get<FlightDetailPayload>('/api/flights/details', { date, key });
/** Manual status refresh (short server cache). Same payload shape as getFlight. */
export const refreshFlightStatus = (date: string, key: string) =>
  get<FlightDetailPayload>('/api/flights/status', { date, key });
