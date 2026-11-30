import { describe, expect, it } from 'vitest';
import { validateForm, type SearchValues } from './SearchForm';

const base: SearchValues = { from: 'LOS', to: 'LHR', date: '2026-12-14', trip: 'oneway', ret: '', pax: 1, children: 0, infSeat: 0, infLap: 0, cabin: 'economy' };
const T = '2026-11-30';
describe('search form validation', () => {
  it('accepts a valid search', () => expect(validateForm(base, T)).toBeNull());
  it.each([
    [{ to: 'LOS' }, /differ/], [{ from: '' }, /departure airport/], [{ to: 'XX' }, /destination/],
    [{ date: '2026-11-01' }, /past/], [{ trip: 'return', ret: '' }, /return date/], [{ trip: 'return', ret: '2026-12-01' }, /before/],
    [{ pax: 0 }, /adult/], [{ pax: 5, children: 5 }, /9/], [{ pax: 1, infLap: 2 }, /lap infant/],
  ] as [Partial<SearchValues>, RegExp][])('rejects %o', (o, msg) => expect(validateForm({ ...base, ...o } as SearchValues, T)).toMatch(msg));
});
