import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { missingCoreFields, type ApiError, type Flight, type FlightPoint } from '../../shared/flight.ts';
import { AirlineBadge } from '../components/FlightCard';
import { Panel, StatusBadge } from '../components/States';
import { findAirline } from '../data/airlines';
import { findAirport } from '../data/airports';
import { FlyawayApiError, getFlight } from '../lib/api';
import { duration, flightCode, localDate, localTime } from '../lib/format';
import { isSaved, saveFlight } from '../lib/storage';

function Row({ k, v }: { k: string; v?: string }) {
  if (!v) return null;
  return <div className="flex justify-between gap-4 border-b border-white/[0.05] py-2.5 text-sm last:border-0"><dt className="text-haze-400">{k}</dt><dd className="text-right font-mono text-white">{v}</dd></div>;
}
const t = (v?: string) => (v ? `${localTime(v)} · ${localDate(v)}` : undefined);

function Side({ title, p }: { title: string; p: FlightPoint }) {
  const ap = findAirport(p.iata);
  return (
    <div className="card p-6">
      <p className="eyebrow">{title}</p>
      <p className="mt-3 font-mono text-4xl text-white">{p.iata ?? '—'}</p>
      <p className="text-sm font-semibold text-haze-200">{ap?.name ?? ''}</p>
      {ap && <p className="text-xs text-haze-500">{ap.city}, {ap.country} · {ap.tz}</p>}
      <dl className="mt-5">
        <Row k="Scheduled" v={t(p.times.scheduled)} />
        <Row k="Estimated (gate)" v={t(p.times.estimatedGate)} />
        <Row k="Estimated (runway)" v={t(p.times.estimated)} />
        <Row k="Actual (gate)" v={t(p.times.actualGate)} />
        <Row k="Actual (runway)" v={t(p.times.actual)} />
        <Row k="Terminal" v={p.terminal} />
        <Row k="Gate" v={p.gate} />
      </dl>
    </div>
  );
}

export default function FlightDetails() {
  const { date = '', key = '' } = useParams();
  const nav = useNavigate();
  const [flight, setFlight] = useState<Flight | null>(null);
  const [fetchedAt, setFetchedAt] = useState<string>();
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);
  const [saved, setSaved] = useState<'idle' | 'saved' | 'error'>('idle');

  const load = () => {
    setLoading(true); setError(null);
    getFlight(date, key)
      .then((r) => { setFlight(r.flight); setFetchedAt(r.fetchedAt); })
      .catch((e) => setError(e instanceof FlyawayApiError ? e.info : { error: String(e), code: 'upstream_unavailable' }))
      .finally(() => setLoading(false));
  };
  useEffect(load, [date, key]);

  useEffect(() => { if (flight && isSaved(date, flight.carrierIata, flight.flightNumber)) setSaved('saved'); }, [flight, date]);
  const canSave = !!(flight?.carrierIata && flight.flightNumber && flight.departure.iata && flight.arrival.iata);
  const save = () => {
    if (!flight || !canSave) return;
    // Only identifiers + a scheduled-time snapshot are kept; live status is always re-fetched.
    const ok = saveFlight({
      departureDate: date, key, carrier: flight.carrierIata!, flightNumber: flight.flightNumber!,
      from: flight.departure.iata!, to: flight.arrival.iata!,
      scheduledDeparture: flight.departure.times.scheduled, scheduledArrival: flight.arrival.times.scheduled,
    });
    setSaved(ok ? 'saved' : 'error');
  };

  if (loading) return <div className="mx-auto max-w-5xl space-y-4 px-4 py-12 sm:px-6"><div className="skeleton h-24" /><div className="grid gap-4 md:grid-cols-2"><div className="skeleton h-72" /><div className="skeleton h-72" /></div></div>;
  if (error || !flight) return <div className="px-4 py-16"><Panel icon="error" title="Flight details unavailable" action={<button onClick={load} className="btn-ghost">Retry</button>}>{error?.error ?? 'No data'}</Panel></div>;

  const airline = findAirline(flight.carrierIata);
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <button onClick={() => nav(-1)} className="text-sm text-haze-400 hover:text-white">← Back</button>
      <div className="card mt-4 flex flex-col gap-5 p-6 sm:flex-row sm:items-center">
        <AirlineBadge iata={flight.carrierIata} size="lg" />
        <div className="flex-1">
          <h1 className="text-2xl font-extrabold text-white">{flightCode(flight)}</h1>
          <p className="text-sm text-haze-300">{flight.carrierName ?? airline?.name ?? flight.carrierIata}{airline?.alliance ? ` · ${airline.alliance}` : ''}</p>
        </div>
        <StatusBadge status={flight.status} />
        {canSave && <button onClick={save} disabled={saved === 'saved'} className="btn-primary">{saved === 'saved' ? 'Saved ✓' : 'Save flight'}</button>}
      </div>
      {saved === 'error' && <p className="mt-2 text-sm text-rose-300">Could not save — browser storage is unavailable (private mode?).</p>}
      {saved === 'saved' && <p className="mt-2 text-right text-xs text-haze-500">Saved on this device. <Link to="/saved" className="text-aero-300">View my trips →</Link></p>}
      {missingCoreFields(flight).length > 0 && <p className="mt-3 text-xs text-haze-500">Some flight details are currently unavailable: {missingCoreFields(flight).join(', ')}.</p>}
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <Side title="Departure" p={flight.departure} />
        <Side title="Arrival" p={flight.arrival} />
      </div>
      <div className="card mt-4 p-6">
        <p className="eyebrow">Flight</p>
        <dl className="mt-3 grid gap-x-10 md:grid-cols-2">
          <Row k="Duration" v={duration(flight.durationMinutes)} />
          <Row k="Stops" v={flight.stops != null ? String(flight.stops) : undefined} />
          <Row k="Aircraft (IATA)" v={flight.aircraftIata} />
          <Row k="Aircraft (ICAO)" v={flight.aircraftIcao} />
          <Row k="Service type" v={flight.serviceType} />
          <Row k="Codeshares" v={flight.codeshares?.join(', ')} />
          <Row k="Status last updated" v={flight.lastUpdated} />
        </dl>
      </div>
      <p className="mt-6 text-center text-[11px] text-haze-500">Source: OAG Flight Info · retrieved {fetchedAt ? new Date(fetchedAt).toLocaleString() : '—'} · times are local to each airport. This is schedule/status data, not a live aircraft position.</p>
    </div>
  );
}
