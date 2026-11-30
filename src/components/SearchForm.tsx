import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { AirportInput } from './AirportInput';
import { IATA_AIRPORT } from '../../supabase/functions/_shared/flight.ts';
import { todayISO } from '../lib/format';
import { pushRecent } from '../lib/history';

export interface SearchValues { from: string; to: string; date: string; trip: 'oneway' | 'return'; ret: string; pax: number; cabin: string }

const CABINS = [
  ['economy', 'Economy'], ['premium_economy', 'Premium economy'], ['business', 'Business'], ['first', 'First'],
] as const;

export function validateForm(v: SearchValues): string | null {
  if (!IATA_AIRPORT.test(v.from)) return 'Choose a departure airport';
  if (!IATA_AIRPORT.test(v.to)) return 'Choose an arrival airport';
  if (v.from === v.to) return 'Departure and arrival airports must differ';
  if (!v.date) return 'Choose a departure date';
  if (v.date < todayISO()) return 'Departure date cannot be in the past';
  if (v.trip === 'return') {
    if (!v.ret) return 'Choose a return date';
    if (v.ret < v.date) return 'Return date must be on or after departure';
  }
  if (v.pax < 1 || v.pax > 9) return 'Passengers must be between 1 and 9';
  return null;
}

export function SearchForm({ initial, compact = false }: { initial?: Partial<SearchValues>; compact?: boolean }) {
  const nav = useNavigate();
  const [v, setV] = useState<SearchValues>({
    from: initial?.from ?? '', to: initial?.to ?? '', date: initial?.date ?? todayISO(),
    trip: initial?.trip ?? 'oneway', ret: initial?.ret ?? '', pax: initial?.pax ?? 1, cabin: initial?.cabin ?? 'economy',
  });
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof SearchValues>(k: K, val: SearchValues[K]) => { setV((s) => ({ ...s, [k]: val })); setError(null); };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const err = validateForm(v);
    if (err) return setError(err);
    pushRecent(v);
    const q = new URLSearchParams({ from: v.from, to: v.to, date: v.date, trip: v.trip, pax: String(v.pax), cabin: v.cabin });
    if (v.trip === 'return') q.set('ret', v.ret);
    nav(`/flights/results?${q}`);
  };

  return (
    <form onSubmit={submit} className={`card p-4 sm:p-5 ${compact ? '' : 'shadow-[0_30px_80px_-30px_rgba(47,123,255,.45)]'}`} noValidate>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {(['oneway', 'return'] as const).map((t) => (
          <button key={t} type="button" onClick={() => set('trip', t)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${v.trip === t ? 'bg-white text-night-950' : 'text-haze-300 hover:text-white'}`}>
            {t === 'oneway' ? 'One-way' : 'Round trip'}
          </button>
        ))}
        <div className="ml-auto flex items-center gap-2">
          <label className="sr-only" htmlFor="pax">Passengers</label>
          <div className="flex items-center rounded-full border border-white/10">
            <button type="button" aria-label="Fewer passengers" className="px-3 py-1.5 text-haze-300 hover:text-white disabled:opacity-30" disabled={v.pax <= 1} onClick={() => set('pax', v.pax - 1)}>−</button>
            <span id="pax" className="min-w-[78px] text-center text-xs font-semibold text-white">{v.pax} {v.pax === 1 ? 'adult' : 'adults'}</span>
            <button type="button" aria-label="More passengers" className="px-3 py-1.5 text-haze-300 hover:text-white disabled:opacity-30" disabled={v.pax >= 9} onClick={() => set('pax', v.pax + 1)}>+</button>
          </div>
          <label className="sr-only" htmlFor="cabin">Cabin class</label>
          <select id="cabin" value={v.cabin} onChange={(e) => set('cabin', e.target.value)}
            className="rounded-full border border-white/10 bg-transparent px-3 py-1.5 text-xs font-semibold text-white outline-none">
            {CABINS.map(([k, l]) => <option key={k} value={k} className="bg-night-900">{l}</option>)}
          </select>
        </div>
      </div>

      <div className={`grid gap-3 ${v.trip === 'return' ? 'lg:grid-cols-[1fr_auto_1fr_170px_170px_auto]' : 'lg:grid-cols-[1fr_auto_1fr_190px_auto]'} items-end`}>
        <AirportInput label="From" value={v.from} onChange={(x) => set('from', x)} icon="dep" />
        <button type="button" aria-label="Swap airports" onClick={() => setV((s) => ({ ...s, from: s.to, to: s.from }))}
          className="mx-auto mb-1 grid h-10 w-10 place-items-center rounded-full border border-white/10 text-haze-300 transition hover:rotate-180 hover:border-aero-500 hover:text-white">
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" /></svg>
        </button>
        <AirportInput label="To" value={v.to} onChange={(x) => set('to', x)} icon="arr" />
        <div>
          <label htmlFor="date" className="label">Depart</label>
          <input id="date" type="date" className="field [color-scheme:dark]" value={v.date} min={todayISO()} onChange={(e) => set('date', e.target.value)} />
        </div>
        {v.trip === 'return' && (
          <div>
            <label htmlFor="ret" className="label">Return</label>
            <input id="ret" type="date" className="field [color-scheme:dark]" value={v.ret} min={v.date} onChange={(e) => set('ret', e.target.value)} />
          </div>
        )}
        <button type="submit" className="btn-primary h-[46px]">
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
          Search
        </button>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-rose-300">{error}</p>}
    </form>
  );
}
