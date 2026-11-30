import { describe, expect, it } from 'vitest';
import { dayOffset, duration, localTime, statusTone } from './format';

describe('format', () => {
  it('keeps airport-local times unshifted', () => expect(localTime('2026-11-30T22:35')).toBe('22:35'));
  it('formats durations', () => { expect(duration(395)).toBe('6h 35m'); expect(duration(45)).toBe('45m'); expect(duration()).toBeUndefined(); });
  it('computes day offsets', () => expect(dayOffset('2026-11-30T22:00', '2026-12-01T05:00')).toBe(1));
  it('maps status tones', () => { expect(statusTone('Cancelled')).toBe('bad'); expect(statusTone('Delayed')).toBe('warn'); expect(statusTone('Scheduled')).toBe('neutral'); });
});
