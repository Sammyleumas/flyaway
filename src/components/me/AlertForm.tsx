import { useState, type FormEvent } from 'react';
import { validateAlertInput, type AlertCriteria } from '../../../shared/alerts.ts';
import { AirportInput } from '../AirportInput';
import { CABINS } from '../SearchForm';
import { todayISO } from '../../lib/format';
import { createAlert } from '../../lib/userData';

export const CURRENCIES = ['NGN', 'USD', 'GBP', 'EUR', 'GHS', 'KES', 'ZAR', 'AED', 'CAD'];

export interface AlertPrefill { criteria: Partial<AlertCriteria>; observed?: { amount: number; currency: string; offerId: string } }

export function AlertForm({ prefill, defaultCurrency, onDone }: { prefill?: AlertPrefill; defaultCurrency: string; onDone: (msg: string) => void }) {
  const p = prefill?.criteria ?? {};
  const [c, setC] = useState<AlertCriteria>({
    origin: p.origin ?? '', destination: p.destination ?? '', departureDate: p.departureDate ?? '', returnDate: p.returnDate,
    adults: p.adults ?? 1, children: p.children ?? 0, infantsInSeat: p.infantsInSeat ?? 0, infantsOnLap: p.infantsOnLap ?? 0,
    cabinClass: p.cabinClass ?? 'economy', maxStops: p.maxStops, currency: prefill?.observed?.currency || p.currency || defaultCurrency,
  });
  const [target, setTarget] = useState(prefill?.observed ? String(Math.floor(prefill.observed.amount * 0.9)) : '');
  const [err, setErr] = useState<string | null>(null);
  const set = <K extends keyof AlertCriteria>(k: K, v: AlertCriteria[K]) => { setC((s) => ({ ...s, [k]: v })); setErr(null); };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const t = Number(target);
    const v = validateAlertInput(c, t, todayISO());
    if (v) return setErr(v);
    const baseline = prefill?.observed && prefill.observed.currency === c.currency ? { ...prefill.observed, at: new Date().toISOString() } : null;
    const r = createAlert({ ...c, returnDate: c.returnDate || undefined }, t, baseline);
    if (r === 'duplicate') return setErr('You already have an alert for exactly this search.');
    onDone(r === 'saved' ? 'Price alert created. It is checked while FLYAWAY is open.' : 'Alert created for this session only — browser storage is unavailable.');
  };
  return (
    <form onSubmit={submit} className="space-y-4" noValidate aria-label="Create price alert">
      {prefill?.observed && <p className="rounded-xl bg-night-800 px-3 py-2 text-xs text-haze-300">Current observed fare: <span className="font-semibold text-white">{new Intl.NumberFormat(undefined, { style: 'currency', currency: prefill.observed.currency }).format(prefill.observed.amount)}</span> (provider quote, may change)</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <AirportInput label="From" value={c.origin} onChange={(x) => set('origin', x)} />
        <AirportInput label="To" value={c.destination} onChange={(x) => set('destination', x)} icon="arr" />
        <div><label className="label" htmlFor="al-d">Depart</label><input id="al-d" type="date" min={todayISO()} className="field" value={c.departureDate} onChange={(e) => set('departureDate', e.target.value)} /></div>
        <div><label className="label" htmlFor="al-r">Return (optional)</label><input id="al-r" type="date" min={c.departureDate || todayISO()} className="field" value={c.returnDate ?? ''} onChange={(e) => set('returnDate', e.target.value || undefined)} /></div>
        <div><label className="label" htmlFor="al-c">Cabin</label><select id="al-c" className="field" value={c.cabinClass} onChange={(e) => set('cabinClass', e.target.value as AlertCriteria['cabinClass'])}>{CABINS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
        <div><label className="label" htmlFor="al-s">Stops</label><select id="al-s" className="field" value={c.maxStops ?? ''} onChange={(e) => set('maxStops', e.target.value === '' ? undefined : (Number(e.target.value) as 0 | 1 | 2))}><option value="">Any</option><option value="0">Direct only</option><option value="1">Up to 1 stop</option><option value="2">Up to 2 stops</option></select></div>
        <div><label className="label" htmlFor="al-a">Adults</label><input id="al-a" type="number" min={1} max={9} className="field" value={c.adults} onChange={(e) => set('adults', Math.max(1, Math.min(9, Number(e.target.value) || 1)))} /></div>
        <div><label className="label" htmlFor="al-ch">Children</label><input id="al-ch" type="number" min={0} max={8} className="field" value={c.children} onChange={(e) => set('children', Math.max(0, Math.min(8, Number(e.target.value) || 0)))} /></div>
        <div><label className="label" htmlFor="al-cur">Currency</label><select id="al-cur" className="field" value={c.currency} onChange={(e) => set('currency', e.target.value)}>{CURRENCIES.map((x) => <option key={x}>{x}</option>)}</select></div>
        <div><label className="label" htmlFor="al-t">Target price ({c.currency})</label><input id="al-t" type="number" min={1} inputMode="numeric" className="field" placeholder="e.g. 800000" value={target} onChange={(e) => { setTarget(e.target.value); setErr(null); }} /></div>
      </div>
      <p className="text-xs text-haze-500">Notify me when a comparable fare — same route, dates, passengers, cabin, stop limit and currency ({c.currency}) — is at or below my target. Fares in other currencies are never converted or compared.</p>
      {err && <p role="alert" className="text-sm text-rose-600">{err}</p>}
      <button className="btn-primary">Create alert</button>
    </form>
  );
}
