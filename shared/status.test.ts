import { describe, expect, it } from 'vitest';
import { mapStatus } from './status.ts';
import { dayDiff, minutesBetween, resolveTime } from './time.ts';

describe('mapStatus', () => {
  it.each([
    ['Scheduled', 'SCHEDULED'], ['On Time', 'SCHEDULED'], ['Boarding', 'BOARDING'], ['Departed', 'DEPARTED'],
    ['OutGate', 'DEPARTED'], ['InAir', 'IN_FLIGHT'], ['En Route', 'IN_FLIGHT'], ['Landed', 'LANDED'], ['Arrived', 'LANDED'],
    ['Delayed', 'DELAYED'], ['Cancelled', 'CANCELLED'], ['CANCELED', 'CANCELLED'], ['Diverted', 'DIVERTED'],
    ['Something new', 'UNKNOWN'],
  ])('%s → %s', (raw, code) => {
    const s = mapStatus(raw, { provider: 'OAG' });
    expect(s.status).toBe(code);
    expect(s.source).toBe('provider');
    expect(s.raw).toBe(raw);
  });
  it('missing status is UNKNOWN with source none — never inferred', () => {
    expect(mapStatus(undefined)).toMatchObject({ status: 'UNKNOWN', source: 'none', raw: null, updatedAt: null });
  });
  it('specific negative states win over generic words', () => {
    expect(mapStatus('Cancelled - was scheduled').status).toBe('CANCELLED');
    expect(mapStatus('Delayed departure').status).toBe('DELAYED');
  });
  it('supports provider-specific overrides', () => {
    expect(mapStatus('X9', { overrides: { x9: 'BOARDING' } }).status).toBe('BOARDING');
  });
});

describe('resolveTime', () => {
  it('prefers provider local time verbatim', () => {
    const r = resolveTime('2026-11-30T22:35', '2026-11-30T21:35', 'Africa/Lagos')!;
    expect(r).toMatchObject({ time: '22:35', date: '2026-11-30', basis: 'local', zone: 'Africa/Lagos' });
    expect(r.original).toEqual({ local: '2026-11-30T22:35', utc: '2026-11-30T21:35' });
  });
  it('converts UTC with IANA zones (no fixed offsets): Lagos UTC+1', () => {
    expect(resolveTime(undefined, '2026-11-30T21:35', 'Africa/Lagos')).toMatchObject({ time: '22:35', basis: 'converted' });
  });
  it('handles DST correctly: London is UTC+0 in winter, UTC+1 in summer', () => {
    expect(resolveTime(undefined, '2026-12-01T05:00', 'Europe/London')!.time).toBe('05:00');
    expect(resolveTime(undefined, '2026-07-01T05:00', 'Europe/London')!.time).toBe('06:00');
  });
  it('rolls the date for overnight conversion', () => {
    const r = resolveTime(undefined, '2026-11-30T23:30', 'Asia/Dubai')!; // UTC+4
    expect(r).toMatchObject({ date: '2026-12-01', time: '03:30' });
  });
  it('labels UTC when the zone cannot be verified', () => {
    expect(resolveTime(undefined, '2026-11-30T21:35', 'Not/AZone')).toMatchObject({ basis: 'utc', zoneLabel: 'UTC', time: '21:35' });
    expect(resolveTime(undefined, '2026-11-30T21:35')).toMatchObject({ basis: 'utc' });
  });
  it('returns null when nothing usable was supplied', () => {
    expect(resolveTime(undefined, undefined, 'Europe/London')).toBeNull();
    expect(resolveTime('garbage', undefined)).toBeNull();
  });
  it('overnight arrivals: day difference across zones', () => {
    const dep = resolveTime('2026-11-30T22:00', undefined, 'Africa/Lagos')!;
    const arr = resolveTime('2026-12-01T05:00', undefined, 'Europe/London')!;
    expect(dayDiff(dep.date, arr.date)).toBe(1);
  });
  it('computes elapsed minutes only from absolute (UTC) times', () => {
    const a = resolveTime('2026-11-30T22:00', '2026-11-30T21:00', 'Africa/Lagos');
    const b = resolveTime('2026-12-01T05:00', '2026-12-01T05:00', 'Europe/London');
    expect(minutesBetween(a, b)).toBe(480);
    expect(minutesBetween(resolveTime('2026-11-30T22:00', undefined), b)).toBeNull();
  });
});
