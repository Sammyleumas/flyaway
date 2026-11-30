import type { AircraftListResponse, BBox, FlightTrackResponse, TrackResponse } from '../../shared/tracking.ts';
import { FlyawayApiError } from './api';

export interface TrackingError { message: string; code: string; retryAfterMs?: number }

async function get<T>(path: string, params: Record<string, string | number | undefined> = {}, signal?: AbortSignal): Promise<T> {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined) q.set(k, String(v));
  let res: Response;
  try { res = await fetch(`${path}${q.size ? `?${q}` : ''}`, { signal, headers: { Accept: 'application/json' } }); }
  catch (e) { if ((e as Error).name === 'AbortError') throw e; throw new FlyawayApiError({ error: "We couldn't connect to the aircraft tracking service.", code: 'upstream_unavailable' }); }
  if (!(res.headers.get('content-type') ?? '').includes('application/json'))
    throw new FlyawayApiError({ error: `Tracking API not available at ${path} (HTTP ${res.status}).`, code: 'upstream_unavailable', status: res.status });
  const body = await res.json();
  if (!res.ok) {
    const ra = Number(res.headers.get('Retry-After'));
    throw Object.assign(new FlyawayApiError(body), { retryAfterMs: Number.isFinite(ra) && ra > 0 ? ra * 1000 : undefined });
  }
  return body as T;
}

const round = (v: number) => Math.round(v * 100) / 100;
export const fetchAircraft = (b: BBox, signal?: AbortSignal) =>
  get<AircraftListResponse>('/api/tracking/aircraft', { lamin: round(b.lamin), lomin: round(b.lomin), lamax: round(b.lamax), lomax: round(b.lomax) }, signal);
export const fetchFlightTrack = (flight: string) => get<FlightTrackResponse>('/api/tracking/flight', { flight });
export const fetchTrack = (icao24: string) => get<TrackResponse>('/api/tracking/track', { icao24 });
