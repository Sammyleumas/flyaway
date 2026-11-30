import { Link } from 'react-router-dom';
import { missingCoreFields, type Flight } from '../../shared/flight.ts';
import { findAirline } from '../data/airlines';
import { findAirport } from '../data/airports';
import { dayOffset, duration, flightCode, localTime } from '../lib/format';
import { StatusBadge } from './States';

export function AirlineBadge({ iata, size = 'md' }: { iata?: string; size?: 'md' | 'lg' }) {
  const dim = size === 'lg' ? 'h-14 w-14 text-base' : 'h-10 w-10 text-xs';
  return (
    <span className={`grid shrink-0 place-items-center rounded-xl bg-gradient-to-br from-night-700 to-night-800 font-mono font-medium text-cyan-300 ring-1 ring-white/10 ${dim}`}>
      {iata ?? '—'}
    </span>
  );
}

function TimeBlock({ label, iata, scheduled, estimated, align }: { label: string; iata?: string; scheduled?: string; estimated?: string; align: 'left' | 'right' }) {
  const s = localTime(scheduled), e = localTime(estimated);
  const changed = e && s && e !== s;
  return (
    <div className={align === 'right' ? 'text-right' : ''}>
      <p className="sr-only">{label}</p>
      <p className="font-mono text-2xl font-medium text-white">{changed ? e : s ?? '—'}</p>
      {changed && <p className="font-mono text-xs text-haze-500 line-through">{s}</p>}
      <p className="mt-0.5 text-sm font-semibold text-haze-200">{iata ?? '—'}</p>
      <p className="text-[11px] text-haze-500">{findAirport(iata)?.city ?? ''}</p>
    </div>
  );
}

export function FlightCard({ f, index = 0 }: { f: Flight; index?: number }) {
  const airline = findAirline(f.carrierIata);
  const plus = dayOffset(f.departure.times.scheduled, f.arrival.times.scheduled);
  const dur = duration(f.durationMinutes);
  const canOpen = !!(f.key && f.departureDate);
  const missing = missingCoreFields(f);
  const body = (
    <div className="card group p-5 transition hover:border-aero-500/40 hover:bg-night-800/70 animate-rise" style={{ animationDelay: `${Math.min(index, 10) * 40}ms` }}>
      <div className="flex items-center gap-3">
        <AirlineBadge iata={f.carrierIata} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-white">{f.carrierName ?? airline?.name ?? f.carrierIata ?? 'Airline unavailable'}</p>
          <p className="font-mono text-xs text-haze-400">{flightCode(f)}{f.aircraftIata ? ` · ${f.aircraftIata}` : ''}</p>
        </div>
        <StatusBadge status={f.status} />
      </div>
      <div className="mt-5 grid grid-cols-[auto_1fr_auto] items-center gap-4">
        <TimeBlock label="Departure" iata={f.departure.iata} scheduled={f.departure.times.scheduled} estimated={f.departure.times.estimatedGate ?? f.departure.times.estimated} align="left" />
        <div className="text-center">
          {dur && <p className="text-xs font-medium text-haze-300">{dur}</p>}
          <div className="relative my-2 h-px bg-gradient-to-r from-aero-500/20 via-aero-400 to-aero-500/20">
            <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-night-900 px-1 text-aero-300">✈</span>
          </div>
          {f.stops != null && <p className="text-[11px] text-haze-500">{f.stops === 0 ? 'Nonstop' : `${f.stops} stop${f.stops > 1 ? 's' : ''}`}</p>}
        </div>
        <div className="relative">
          <TimeBlock label="Arrival" iata={f.arrival.iata} scheduled={f.arrival.times.scheduled} estimated={f.arrival.times.estimatedGate ?? f.arrival.times.estimated} align="right" />
          {plus > 0 && <span className="absolute -right-1 -top-2 text-[10px] font-bold text-cyan-400">+{plus}</span>}
        </div>
      </div>
      {missing.length > 0 && (
        <p className="mt-4 text-[11px] text-haze-500" title={`Not supplied by OAG: ${missing.join(', ')}`}>
          Some flight details are currently unavailable.
        </p>
      )}
      {f.codeshares && <p className="mt-4 truncate text-[11px] text-haze-500">Also marketed as {f.codeshares.slice(0, 4).join(', ')}{f.codeshares.length > 4 ? '…' : ''}</p>}
    </div>
  );
  return canOpen ? <Link to={`/flight/${f.departureDate}/${encodeURIComponent(f.key!)}`} className="block focus:outline-none focus-visible:ring-2 focus-visible:ring-aero-500 rounded-2xl">{body}</Link> : body;
}
