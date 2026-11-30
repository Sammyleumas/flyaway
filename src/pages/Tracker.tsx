import { useState, type FormEvent } from 'react';
import type { ApiError, Flight } from '../../supabase/functions/_shared/flight.ts';
import { FlightCard } from '../components/FlightCard';
import { FlightSkeleton, PageHeader, Panel } from '../components/States';
import { FlyawayApiError, searchFlights } from '../lib/api';
import { todayISO } from '../lib/format';

export default function Tracker() {
  const [code, setCode] = useState('');
  const [date, setDate] = useState(todayISO());
  const [flights, setFlights] = useState<Flight[] | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const m = code.trim().toUpperCase().replace(/\s+/g, '').match(/^([A-Z0-9]{2})(\d{1,4}[A-Z]?)$/);
    if (!m) return setFormErr('Enter a flight number like BA74 or P4 7202');
    setFormErr(null); setLoading(true); setError(null); setFlights(null);
    try { setFlights((await searchFlights({ carrier: m[1], flightNumber: m[2], date })).flights); }
    catch (err) { setError(err instanceof FlyawayApiError ? err.info : { error: String(err), code: 'upstream_unavailable' }); }
    finally { setLoading(false); }
  };

  return (
    <>
      <PageHeader eyebrow="Flight tracker" title="Track a flight by number">Follow scheduled, estimated and actual times for a specific flight. Status comes from OAG; live map positions are a separate service.</PageHeader>
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <form onSubmit={submit} className="card grid gap-3 p-5 sm:grid-cols-[1fr_200px_auto] sm:items-end" noValidate>
          <div><label className="label" htmlFor="fn">Flight number</label><input id="fn" className="field font-mono uppercase" placeholder="e.g. BA74" value={code} onChange={(e) => setCode(e.target.value)} /></div>
          <div><label className="label" htmlFor="td">Date</label><input id="td" type="date" className="field [color-scheme:dark]" value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <button className="btn-primary h-[46px]" disabled={loading}>{loading ? 'Tracking…' : 'Track'}</button>
          {formErr && <p role="alert" className="text-sm text-rose-300 sm:col-span-3">{formErr}</p>}
        </form>
        <div className="mt-8 space-y-3">
          {loading && [0, 1].map((i) => <FlightSkeleton key={i} />)}
          {error && <Panel icon="error" title="Could not retrieve flight status">{error.error}</Panel>}
          {flights && flights.length === 0 && <Panel icon="empty" title="No flight found">OAG has no record of that flight on this date.</Panel>}
          {flights?.map((f, i) => <FlightCard key={i} f={f} index={i} />)}
        </div>
      </div>
    </>
  );
}
