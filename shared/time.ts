// FLYAWAY — airport time resolution.
// Precedence for each displayed time:
//   1. Provider-supplied airport-local time  → shown as-is ("local", verified by provider).
//   2. Provider UTC time + IANA zone from our airport directory → converted with Intl (DST-aware; never a fixed offset).
//   3. Provider UTC time, no zone available  → shown and labelled as UTC.
// The original provider values are always kept alongside the display value.

export type TimeBasis = 'local' | 'converted' | 'utc';

export interface ResolvedTime {
  /** "HH:mm" */
  time: string;
  /** "YYYY-MM-DD" in the displayed zone. */
  date: string;
  basis: TimeBasis;
  /** IANA zone or "UTC". */
  zone: string | null;
  /** Short zone label, e.g. "WAT", "GMT", "UTC". */
  zoneLabel: string | null;
  /** Original provider strings. */
  original: { local?: string; utc?: string };
}

const LOCAL_RE = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/;

export function isValidTimeZone(tz?: string): tz is string {
  if (!tz) return false;
  try { new Intl.DateTimeFormat('en-GB', { timeZone: tz }); return true; } catch { return false; }
}

function parts(utcMs: number, tz: string) {
  const f = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'short',
  }).formatToParts(new Date(utcMs));
  const g = (t: string) => f.find((p) => p.type === t)?.value ?? '';
  return { date: `${g('year')}-${g('month')}-${g('day')}`, time: `${g('hour')}:${g('minute')}`, zoneName: g('timeZoneName') };
}

function zoneLabelAt(tz: string, localDate: string, localTime: string): string | null {
  // Label for a provider-local wall time: evaluate the zone abbreviation near that instant.
  const guess = Date.parse(`${localDate}T${localTime}:00Z`);
  return Number.isNaN(guess) ? null : parts(guess, tz).zoneName || null;
}

export function resolveTime(local: string | undefined, utc: string | undefined, tz?: string): ResolvedTime | null {
  const original = { ...(local ? { local } : {}), ...(utc ? { utc } : {}) };
  const zone = isValidTimeZone(tz) ? tz : null;
  const lm = local?.match(LOCAL_RE);
  if (lm) {
    return { date: lm[1], time: lm[2], basis: 'local', zone, zoneLabel: zone ? zoneLabelAt(zone, lm[1], lm[2]) : null, original };
  }
  const um = utc?.match(LOCAL_RE);
  if (!um) return null;
  const ms = Date.parse(`${um[1]}T${um[2]}:00Z`);
  if (Number.isNaN(ms)) return null;
  if (zone) {
    const p = parts(ms, zone);
    return { date: p.date, time: p.time, basis: 'converted', zone, zoneLabel: p.zoneName || null, original };
  }
  return { date: um[1], time: um[2], basis: 'utc', zone: 'UTC', zoneLabel: 'UTC', original };
}

/** Whole-day difference between two local dates (e.g. +1 for an overnight arrival). */
export function dayDiff(fromDate?: string, toDate?: string): number {
  if (!fromDate || !toDate) return 0;
  const a = Date.parse(fromDate), b = Date.parse(toDate);
  return Number.isNaN(a) || Number.isNaN(b) ? 0 : Math.round((b - a) / 864e5);
}

/** Minutes between two resolved times when both share a reliable absolute basis. */
export function minutesBetween(a: ResolvedTime | null, b: ResolvedTime | null): number | null {
  const abs = (r: ResolvedTime | null) => (r?.original.utc ? Date.parse(`${r.original.utc.slice(0, 16)}:00Z`) : NaN);
  const x = abs(a), y = abs(b);
  return Number.isNaN(x) || Number.isNaN(y) ? null : Math.round((y - x) / 60000);
}
