import { useCallback, useEffect, useReducer, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ISO_DATE, missingCoreFields, type ApiError } from '../../shared/flight.ts';
import { AirlineBadge } from '../components/FlightCard';
import { FlightStatusBadge } from '../components/FlightStatus';
import { AirportSection, JourneyTimeline, MetaGrid, UNAVAILABLE } from '../components/FlightDetailParts';
import { Panel } from '../components/States';
import { findAirline } from '../data/airlines';
import { FlyawayApiError, getFlight, refreshFlightStatus, type FlightDetailPayload } from '../lib/api';
import { flightCode } from '../lib/format';
import { canRefresh, initialRefresh, refreshCooldownMs, refreshReducer } from '../lib/refresh';
import { isSaved, saveFlight } from '../lib/storage';

const KEY_RE = /^[A-Za-z0-9._~-]{1,200}$/;

const ERROR_COPY: Partial<Record<ApiError['code'], [string, string]>> = {
  not_found: ['Flight not found', 'This flight could not be found. The schedule may have changed or the link is out of date.'],
  bad_request: ['Invalid flight link', 'The departure date or flight identifier in this link is not valid.'],
  unauthorized: ['Flight data service authentication failed.', 'The OAG credentials were rejected or the subscription has expired.'],
  rate_limited: ['Flight search is temporarily limited. Please try again shortly.', 'The flight data service is limiting requests.'],
  timeout: ["We couldn't connect to the flight data service.", 'The request timed out.'],
  upstream_unavailable: ["We couldn't connect to the flight data service.", 'Please check your connection and try again.'],
  upstream_error: ['The flight data service is unavailable.', 'Please try again in a few minutes.'],
  invalid_response: ['The flight data service returned an unexpected response.', 'No details are shown so nothing inaccurate is displayed.'],
  not_configured: ['Flight data service not configured', 'The OAG API key has not been set on the server.'],
};

const toError = (e: unknown): ApiError => (e instanceof FlyawayApiError ? e.info : { error: String(e), code: 'upstream_unavailable' });
const fmtClock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

export default function FlightDetails() {
  const { date = '', key = '' } = useParams();
  const nav = useNavigate();
  const [s, dispatch] = useReducer(refreshReducer<FlightDetailPayload>, undefined, initialRefresh<FlightDetailPayload>);
  const [saved, setSaved] = useState<'idle' | 'saved' | 'error'>('idle');
  const [, tick] = useState(0);
  const cooldown = refreshCooldownMs();
  const validLink = ISO_DATE.test(date) && KEY_RE.test(key);

  const load = useCallback(() => {
    if (!validLink) return;
    dispatch({ type: 'load' });
    getFlight(date, key)
      .then((data) => dispatch({ type: 'success', data, at: new Date().toISOString(), cooldownMs: cooldown }))
      .catch((e) => dispatch({ type: 'failure', error: toError(e), cooldownMs: cooldown }));
  }, [date, key, validLink, cooldown]);
  useEffect(load, [load]);

  const refresh = () => {
    if (!canRefresh(s)) return;
    dispatch({ type: 'refresh' });
    refreshFlightStatus(date, key)
      .then((data) => dispatch({ type: 'success', data, at: new Date().toISOString(), cooldownMs: cooldown }))
      .catch((e) => dispatch({ type: 'failure', error: toError(e), cooldownMs: cooldown }));
  };

  // Re-render once a second only while a cooldown is counting down (no network activity).
  const waitMs = Math.max(0, s.nextAllowedAt - Date.now());
  useEffect(() => {
    if (!waitMs || s.phase !== 'idle') return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [waitMs, s.phase]);

  const flight = s.data?.flight;
  useEffect(() => { if (flight && isSaved(date, flight.carrierIata, flight.flightNumber)) setSaved('saved'); }, [flight, date]);

  if (!validLink) return <div className="px-4 py-16"><Panel icon="error" title={ERROR_COPY.bad_request![0]}>{ERROR_COPY.bad_request![1]}</Panel></div>;

  if (s.phase === 'loading' || (!s.data && !s.loadError)) {
    return (
      <div className="mx-auto max-w-5xl space-y-4 px-4 py-10 sm:px-6" role="status" aria-live="polite">
        <p className="text-sm text-haze-300">Loading flight details...</p>
        <div className="skeleton h-28" /><div className="skeleton h-32" />
        <div className="grid gap-4 md:grid-cols-2"><div className="skeleton h-80" /><div className="skeleton h-80" /></div>
      </div>
    );
  }

  if (!s.data || !flight) {
    const [title, body] = ERROR_COPY[s.loadError!.code] ?? ['Flight details unavailable', 'Please try again.'];
    const retry = !['not_found', 'bad_request', 'not_configured'].includes(s.loadError!.code);
    return <div className="px-4 py-16"><Panel icon={s.loadError!.code === 'not_found' ? 'empty' : 'error'} title={title}
      action={<div className="flex justify-center gap-2">{retry && <button onClick={load} className="btn-ghost">Try again</button>}<Link to="/flights" className="btn-ghost">New search</Link></div>}>{body}</Panel></div>;
  }

  const { status, fetchedAt } = s.data;
  const airline = findAirline(flight.carrierIata);
  const opAirline = findAirline(flight.operatingCarrierIata);
  const canSave = !!(flight.carrierIata && flight.flightNumber && flight.departure.iata && flight.arrival.iata);
  const missing = missingCoreFields(flight);
  const save = () => {
    if (!canSave) return;
    const ok = saveFlight({ departureDate: date, key, carrier: flight.carrierIata!, flightNumber: flight.flightNumber!, from: flight.departure.iata!, to: flight.arrival.iata!,
      scheduledDeparture: flight.departure.times.scheduled, scheduledArrival: flight.arrival.times.scheduled });
    setSaved(ok ? 'saved' : 'error');
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <button onClick={() => nav(-1)} className="text-sm text-haze-400 hover:text-white">← Back</button>

      {/* Identity header */}
      <header className="card mt-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-4">
          <AirlineBadge iata={flight.carrierIata} size="lg" />
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">{flightCode(flight)}</h1>
            <p className="text-sm text-haze-300">{flight.carrierName ?? airline?.name ?? (flight.carrierIata ? `Airline ${flight.carrierIata}` : 'Airline unavailable')}</p>
            {flight.operatingCarrierIata && (
              <p className="mt-0.5 text-xs text-haze-400">Operated by {opAirline?.name ?? flight.operatingCarrierIata}{flight.operatingFlightNumber ? ` as ${flight.operatingCarrierIata}${flight.operatingFlightNumber}` : ''}</p>
            )}
          </div>
          <FlightStatusBadge status={status} showUnknown size="md" />
        </div>

        {/* Monitoring bar */}
        <div className="mt-5 flex flex-col gap-3 border-t border-white/[0.06] pt-4 text-xs sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-0.5 text-haze-400">
            <p>Retrieved from OAG at <span className="font-mono text-haze-200">{s.lastSuccessAt ? fmtClock(s.lastSuccessAt) : '—'}</span>
              <span className="text-haze-500"> · updates only when you refresh</span></p>
            <p>Provider status timestamp: <span className="font-mono text-haze-200">{status.updatedAt ?? 'not supplied'}</span>
              {fetchedAt && s.lastSuccessAt && Math.abs(Date.parse(fetchedAt) - Date.parse(s.lastSuccessAt)) > 5000 && <span className="text-haze-500"> · served from a {Math.round((Date.parse(s.lastSuccessAt) - Date.parse(fetchedAt)) / 1000)}s-old cache</span>}</p>
          </div>
          <div className="flex items-center gap-2">
            {flight.carrierIata && flight.flightNumber && (
              <Link to={`/live?${new URLSearchParams({ flight: `${flight.carrierIata}${flight.flightNumber}`, ...(flight.departure.iata ? { from: flight.departure.iata } : {}), ...(flight.arrival.iata ? { to: flight.arrival.iata } : {}) })}`}
                className="btn-ghost !py-2" title="Look for an aircraft currently broadcasting this flight's callsign">Find live position</Link>
            )}
            {canSave && <button onClick={save} disabled={saved === 'saved'} className="btn-ghost !py-2">{saved === 'saved' ? 'Saved ✓' : 'Save flight'}</button>}
            <button onClick={refresh} disabled={!canRefresh(s)} aria-busy={s.phase === 'refreshing'} className="btn-primary !py-2">
              <svg viewBox="0 0 24 24" className={`h-4 w-4 ${s.phase === 'refreshing' ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5" /></svg>
              {s.phase === 'refreshing' ? 'Refreshing…' : waitMs > 0 ? `Refresh in ${Math.ceil(waitMs / 1000)}s` : 'Refresh status'}
            </button>
          </div>
        </div>
        {s.refreshError && (
          <p role="alert" className="mt-3 rounded-lg bg-rose-400/10 px-3 py-2 text-xs text-rose-700">
            Refresh failed: {(ERROR_COPY[s.refreshError.code] ?? [s.refreshError.error])[0]} Showing the information retrieved at {s.lastSuccessAt ? fmtClock(s.lastSuccessAt) : 'the last successful update'}.
          </p>
        )}
        {saved === 'error' && <p className="mt-2 text-xs text-rose-600">Could not save — browser storage is unavailable.</p>}
        {status.source === 'none' && <p className="mt-3 text-xs text-haze-500">Operational status: {UNAVAILABLE} Times below are the published schedule unless marked Estimated or Actual.</p>}
      </header>

      {missing.length > 0 && <p className="mt-3 text-xs text-haze-500">Some flight details are currently unavailable: {missing.join(', ')}.</p>}

      <div className="mt-4"><JourneyTimeline f={flight} /></div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <AirportSection side="departure" p={flight.departure} />
        <AirportSection side="arrival" p={flight.arrival} />
      </div>

      <section className="card mt-4 p-5 sm:p-6">
        <p className="eyebrow">Flight information</p>
        <div className="mt-3">
          <MetaGrid items={[
            ['Airline code', [flight.carrierIata, flight.carrierIcao].filter(Boolean).join(' / ') || undefined],
            ['Flight number', flight.flightNumber],
            ['Aircraft type', [flight.aircraftIata, flight.aircraftIcao].filter(Boolean).join(' / ') || undefined],
            ['Distance', flight.distanceKm != null ? `${flight.distanceKm.toLocaleString()} km` : undefined],
            ['Stops', flight.intermediateAirports ? `${flight.intermediateAirports.length} (${flight.intermediateAirports.join(', ')})` : flight.stops != null ? String(flight.stops) : undefined],
            ['Service type', flight.serviceType],
            ['Codeshares', flight.codeshares?.join(', ')],
            ['Schedule instance key', flight.key ?? key],
            ['Departure date (local)', flight.departureDate ?? date],
            ['Data provider', 'OAG Flight Info API'],
          ]} />
        </div>
      </section>

      <p className="mt-6 text-center text-[11px] leading-relaxed text-haze-500">
        Schedule and status information from OAG. Scheduled times are published timetables; estimated and actual times appear only when OAG reports them.
        FLYAWAY does not infer departures or delays from the clock. This is not a live aircraft position.
      </p>
    </div>
  );
}
