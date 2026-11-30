import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { AirportInput } from './AirportInput';
import { IATA_AIRPORT } from '../../shared/flight.ts';
import { todayISO } from '../lib/format';
import { pushRecent } from '../lib/history';
import { loadPrefs, savePrefs } from '../lib/storage';

export interface SearchValues {
  from: string; to: string; date: string; trip: 'oneway' | 'return'; ret: string;
  /** adults */ pax: number; children: number; infSeat: number; infLap: number; cabin: string;
}

export const CABINS = [['economy', 'Economy'], ['premium_economy', 'Premium Economy'], ['business', 'Business'], ['first', 'First Class']] as const;

export function totalPax(v: Pick<SearchValues, 'pax' | 'children' | 'infSeat' | 'infLap'>) { return v.pax + v.children + v.infSeat + v.infLap; }

export function validateForm(v: SearchValues, today = todayISO()): string | null {
  if (!IATA_AIRPORT.test(v.from)) return 'Choose a departure airport';
  if (!IATA_AIRPORT.test(v.to)) return 'Choose a destination airport';
  if (v.from === v.to) return 'Departure and destination airports must differ';
  if (!v.date) return 'Choose a departure date';
  if (v.date < today) return 'Departure date cannot be in the past';
  if (v.trip === 'return') {
    if (!v.ret) return 'Choose a return date';
    if (v.ret < v.date) return 'Return date cannot be before the departure date';
  }
  if (v.pax < 1) return 'At least one adult is required';
  if (totalPax(v) > 9) return 'A maximum of 9 passengers is allowed';
  if (v.infLap > v.pax) return 'Each lap infant must travel with an adult';
  return null;
}

export function toQuery(v: SearchValues): URLSearchParams {
  const q = new URLSearchParams({ from: v.from, to: v.to, date: v.date, trip: v.trip, pax: String(v.pax), cabin: v.cabin });
  if (v.trip === 'return') q.set('ret', v.ret);
  if (v.children) q.set('children', String(v.children));
  if (v.infSeat) q.set('infSeat', String(v.infSeat));
  if (v.infLap) q.set('infLap', String(v.infLap));
  return q;
}

const PAX_ROWS = [
  ['pax', 'Adults', '12+ years', 1],
  ['children', 'Children', '2–11 years', 0],
  ['infSeat', 'Infants (own seat)', 'Under 2', 0],
  ['infLap', 'Infants (on lap)', 'Under 2', 0],
] as const;

function PassengerPicker({ v, set }: { v: SearchValues; set: <K extends keyof SearchValues>(k: K, val: SearchValues[K]) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close); return () => document.removeEventListener('mousedown', close);
  }, []);
  const n = totalPax(v);
  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="dialog"
        className="flex items-center gap-2 rounded-full border border-white/[0.12] px-3.5 py-1.5 text-xs font-semibold text-white">
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>
        {n} {n === 1 ? 'Passenger' : 'Passengers'}
      </button>
      {open && (
        <div role="dialog" aria-label="Passengers" className="absolute right-0 z-30 mt-2 w-72 rounded-2xl border border-white/[0.1] bg-night-900 p-4 shadow-2xl animate-rise">
          {PAX_ROWS.map(([k, label, hint, min]) => (
            <div key={k} className="flex items-center justify-between py-2">
              <div><p className="text-sm font-semibold text-white">{label}</p><p className="text-[11px] text-haze-500">{hint}</p></div>
              <div className="flex items-center gap-3">
                <button type="button" aria-label={`Fewer ${label}`} disabled={v[k] <= min} onClick={() => set(k, v[k] - 1)}
                  className="grid h-8 w-8 place-items-center rounded-full border border-white/[0.15] text-haze-200 disabled:opacity-30">−</button>
                <span className="w-4 text-center text-sm font-semibold text-white" aria-live="polite">{v[k]}</span>
                <button type="button" aria-label={`More ${label}`} disabled={n >= 9 || (k === 'infLap' && v.infLap >= v.pax)} onClick={() => set(k, v[k] + 1)}
                  className="grid h-8 w-8 place-items-center rounded-full border border-white/[0.15] text-haze-200 disabled:opacity-30">+</button>
              </div>
            </div>
          ))}
          <p className="mt-2 text-[11px] text-haze-500">Up to 9 passengers. One lap infant per adult.</p>
          <button type="button" onClick={() => setOpen(false)} className="btn-primary mt-3 w-full !py-2">Done</button>
        </div>
      )}
    </div>
  );
}

export function SearchForm({ initial, compact = false }: { initial?: Partial<SearchValues>; compact?: boolean }) {
  const nav = useNavigate();
  const prefs = loadPrefs();
  const [v, setV] = useState<SearchValues>({
    from: initial?.from ?? prefs.lastFrom ?? '', to: initial?.to ?? prefs.lastTo ?? '', date: initial?.date ?? todayISO(),
    trip: initial?.trip ?? 'oneway', ret: initial?.ret ?? '',
    pax: initial?.pax ?? prefs.adults ?? 1, children: initial?.children ?? prefs.children ?? 0,
    infSeat: initial?.infSeat ?? prefs.infSeat ?? 0, infLap: initial?.infLap ?? prefs.infLap ?? 0,
    cabin: initial?.cabin ?? prefs.cabin ?? 'economy',
  });
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof SearchValues>(k: K, val: SearchValues[K]) => { setV((s) => ({ ...s, [k]: val })); setError(null); };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const err = validateForm(v);
    if (err) return setError(err);
    pushRecent({ from: v.from, to: v.to, date: v.date, trip: v.trip, ret: v.ret || undefined, pax: v.pax, cabin: v.cabin });
    savePrefs({ ...loadPrefs(), lastFrom: v.from, lastTo: v.to, cabin: v.cabin, adults: v.pax, children: v.children, infSeat: v.infSeat, infLap: v.infLap });
    nav(`/flights/results?${toQuery(v)}`);
  };

  return (
    <form onSubmit={submit} className={`card p-4 sm:p-5 ${compact ? '' : 'shadow-[0_24px_60px_-28px_rgba(10,26,58,.45)]'}`} noValidate aria-label="Flight search">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div role="radiogroup" aria-label="Trip type" className="flex gap-1">
          {(['oneway', 'return'] as const).map((t) => (
            <button key={t} type="button" role="radio" aria-checked={v.trip === t} onClick={() => set('trip', t)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${v.trip === t ? 'bg-navy-900 text-snow' : 'text-haze-300 hover:text-white'}`}>
              {t === 'oneway' ? 'One-way' : 'Round trip'}
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <PassengerPicker v={v} set={set} />
          <label className="sr-only" htmlFor="cabin">Cabin class</label>
          <select id="cabin" value={v.cabin} onChange={(e) => set('cabin', e.target.value)}
            className="rounded-full border border-white/[0.12] bg-transparent px-3 py-1.5 text-xs font-semibold text-white outline-none">
            {CABINS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </div>
      </div>

      <div className={`grid items-end gap-3 ${v.trip === 'return' ? 'lg:grid-cols-[1fr_auto_1fr_170px_170px_auto]' : 'lg:grid-cols-[1fr_auto_1fr_190px_auto]'}`}>
        <AirportInput label="From" value={v.from} onChange={(x) => set('from', x)} icon="dep" />
        <button type="button" aria-label="Swap airports" onClick={() => setV((s) => ({ ...s, from: s.to, to: s.from }))}
          className="mx-auto mb-1 grid h-10 w-10 place-items-center rounded-full border border-white/[0.12] text-haze-300 transition hover:rotate-180 hover:border-aero-500 hover:text-aero-600">
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" /></svg>
        </button>
        <AirportInput label="To" value={v.to} onChange={(x) => set('to', x)} icon="arr" />
        <div>
          <label htmlFor="date" className="label">Depart</label>
          <input id="date" type="date" className="field" value={v.date} min={todayISO()} onChange={(e) => set('date', e.target.value)} />
        </div>
        {v.trip === 'return' && (
          <div>
            <label htmlFor="ret" className="label">Return</label>
            <input id="ret" type="date" className="field" value={v.ret} min={v.date} onChange={(e) => set('ret', e.target.value)} />
          </div>
        )}
        <button type="submit" className="btn-primary h-[46px]">
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
          Search
        </button>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-rose-600">{error}</p>}
    </form>
  );
}
