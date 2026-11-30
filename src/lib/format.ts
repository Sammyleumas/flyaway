import type { Flight } from '../../supabase/functions/_shared/flight.ts';

/** OAG times are local wall-clock values at each airport; render them as-is (no browser TZ shift). */
export function localTime(v?: string): string | undefined {
  const m = v?.match(/T(\d{2}):(\d{2})/);
  return m ? `${m[1]}:${m[2]}` : undefined;
}
export function localDate(v?: string): string | undefined {
  const m = v?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return undefined;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}
export function longDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}
export function duration(min?: number): string | undefined {
  if (min == null) return undefined;
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
}
/** Day offset between departure and arrival local dates, e.g. +1. */
export function dayOffset(dep?: string, arr?: string): number {
  if (!dep || !arr) return 0;
  const a = Date.parse(dep.slice(0, 10)), b = Date.parse(arr.slice(0, 10));
  return Number.isNaN(a) || Number.isNaN(b) ? 0 : Math.round((b - a) / 86_400_000);
}
export const flightCode = (f: Flight) => `${f.carrierIata ?? ''}${f.flightNumber ?? ''}` || 'Unknown flight';

export type StatusTone = 'ok' | 'warn' | 'bad' | 'neutral';
export function statusTone(s?: string): StatusTone {
  const v = s?.toLowerCase() ?? '';
  if (/cancel|divert/.test(v)) return 'bad';
  if (/delay|late/.test(v)) return 'warn';
  if (/landed|arrived|in ?air|airborne|departed|on ?time|active/.test(v)) return 'ok';
  return 'neutral';
}
export function todayISO(): string {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
