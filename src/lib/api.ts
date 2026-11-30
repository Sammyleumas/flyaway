import type { ApiError, Flight, FlightPage, SearchInput } from '../../supabase/functions/_shared/flight.ts';
import { supabase } from './supabase';

export class FlyawayApiError extends Error {
  constructor(public info: ApiError) { super(info.error); }
}

async function call<T>(fn: string, body: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new FlyawayApiError({ error: 'Supabase is not configured for this deployment (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).', code: 'not_configured' });
  const { data, error } = await supabase.functions.invoke(fn, { body });
  if (error) {
    // FunctionsHttpError carries the Response in `context`.
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      try { throw new FlyawayApiError(await ctx.json()); } catch (e) { if (e instanceof FlyawayApiError) throw e; }
    }
    throw new FlyawayApiError({ error: error.message || 'Network error', code: 'upstream_unavailable' });
  }
  return data as T;
}

export const searchFlights = (input: SearchInput & { cursor?: string }) => call<FlightPage>("flight-search", { ...input });
export const getFlight = (date: string, key: string) => call<{ flight: Flight; fetchedAt: string }>('flight-details', { date, key });
