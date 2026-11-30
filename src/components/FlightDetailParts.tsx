import type { ReactNode } from 'react';
import type { Flight, FlightPoint, FlightTimeSet } from '../../shared/flight.ts';
import { IATA_AIRPORT } from '../../shared/flight.ts';
import { dayDiff, minutesBetween, resolveTime, type ResolvedTime } from '../../shared/time.ts';
import { findAirport } from '../data/airports';
import { duration, longDate } from '../lib/format';

export const UNAVAILABLE = 'Not available from the current data provider.';

/** Airport master data only for a valid IATA code that exists in the bundled directory — never guessed. */
export function airportInfo(iata?: string) {
  return iata && IATA_AIRPORT.test(iata) ? findAirport(iata) : undefined;
}

function resolvePoint(p: FlightPoint, kind: keyof FlightTimeSet): ResolvedTime | null {
  return resolveTime(p.times[kind], p.timesUtc[kind], airportInfo(p.iata)?.tz);
}

/** Primary display time for a point: actual > estimated > scheduled, gate times preferred. */
export function bestTime(p: FlightPoint) {
  for (const [kind, label] of [['actualGate', 'Actual'], ['actual', 'Actual'], ['estimatedGate', 'Estimated'], ['estimated', 'Estimated'], ['scheduled', 'Scheduled']] as const) {
    const r = resolvePoint(p, kind);
    if (r) return { r, label, kind };
  }
  return null;
}

const BASIS_NOTE: Record<ResolvedTime['basis'], string> = {
  local: 'Airport local time as supplied by the provider',
  converted: 'Converted from provider UTC using the airport time zone',
  utc: 'UTC — airport time zone not verified',
};

function TimeCell({ r }: { r: ResolvedTime | null }) {
  if (!r) return <span className="text-haze-500">—</span>;
  return (
    <span title={`${BASIS_NOTE[r.basis]}. Original: ${[r.original.local && `local ${r.original.local}`, r.original.utc && `UTC ${r.original.utc}`].filter(Boolean).join(', ')}`}>
      <span className="font-mono text-white">{r.time}</span>
      {r.zoneLabel && <span className={`ml-1.5 text-[10px] font-semibold ${r.basis === 'utc' ? 'text-amber-300' : 'text-haze-500'}`}>{r.zoneLabel}</span>}
      <span className="block text-[11px] text-haze-500">{longDate(r.date)}</span>
    </span>
  );
}

/** Scheduled / estimated / actual, kept in separate, labelled rows. Rows with no data are omitted. */
export function TimesTable({ p }: { p: FlightPoint }) {
  const rows: [string, string, keyof FlightTimeSet][] = [
    ['Scheduled', 'Published schedule', 'scheduled'],
    ['Estimated', 'Gate', 'estimatedGate'],
    ['Estimated', 'Runway', 'estimated'],
    ['Actual', 'Gate', 'actualGate'],
    ['Actual', 'Runway', 'actual'],
  ];
  const present = rows.map(([a, b, k]) => [a, b, resolvePoint(p, k)] as const).filter(([, , r]) => r);
  if (!present.length) return <p className="text-sm text-haze-500">Times: {UNAVAILABLE}</p>;
  return (
    <dl className="divide-y divide-white/[0.05]">
      {present.map(([kind, sub, r]) => (
        <div key={kind + sub} className="flex items-start justify-between gap-4 py-2.5">
          <dt className="text-sm">
            <span className={`font-semibold ${kind === 'Actual' ? 'text-emerald-300' : kind === 'Estimated' ? 'text-aero-300' : 'text-haze-200'}`}>{kind}</span>
            <span className="block text-[11px] text-haze-500">{sub}</span>
          </dt>
          <dd className="text-right text-sm"><TimeCell r={r} /></dd>
        </div>
      ))}
      {!present.some(([k]) => k !== 'Scheduled') && (
        <p className="pt-2.5 text-[11px] text-haze-500">Estimated and actual times: {UNAVAILABLE}</p>
      )}
    </dl>
  );
}

function Field({ k, v }: { k: string; v?: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-2 text-sm">
      <dt className="text-haze-400">{k}</dt>
      <dd className="text-right text-white">{v ?? <span className="text-haze-500">—</span>}</dd>
    </div>
  );
}

export function AirportSection({ side, p }: { side: 'departure' | 'arrival'; p: FlightPoint }) {
  const ap = airportInfo(p.iata);
  return (
    <section className="card p-5 sm:p-6" aria-labelledby={`${side}-h`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p id={`${side}-h`} className="eyebrow">{side === 'departure' ? 'Departure' : 'Arrival'}</p>
          <p className="mt-2 font-mono text-4xl text-white">{p.iata ?? '—'}</p>
          {ap ? (
            <>
              <p className="mt-1 text-sm font-semibold text-haze-100">{ap.name}</p>
              <p className="text-xs text-haze-400">{ap.city}, {ap.country}</p>
            </>
          ) : (
            <p className="mt-1 text-xs text-haze-500">Airport name, city and country: {UNAVAILABLE}</p>
          )}
        </div>
        {ap && <span className="shrink-0 rounded-md bg-white/5 px-2 py-1 font-mono text-[10px] text-haze-400" title="Airport time zone (IANA)">{ap.tz}</span>}
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-6 border-y border-white/[0.05]">
        <Field k="Terminal" v={p.terminal} />
        <Field k="Gate" v={p.gate} />
      </dl>
      {(!p.terminal || !p.gate) && <p className="mt-1.5 text-[11px] text-haze-500">{[!p.terminal && 'Terminal', !p.gate && 'Gate'].filter(Boolean).join(' and ')}: {UNAVAILABLE}</p>}
      <div className="mt-4"><TimesTable p={p} /></div>
    </section>
  );
}

/** Journey timeline. Intermediate stops are drawn only when the provider lists them for this flight record. */
export function JourneyTimeline({ f }: { f: Flight }) {
  const dep = bestTime(f.departure), arr = bestTime(f.arrival);
  const schedDep = resolvePoint(f.departure, 'scheduled'), schedArr = resolvePoint(f.arrival, 'scheduled');
  const plus = dayDiff(schedDep?.date ?? dep?.r.date, schedArr?.date ?? arr?.r.date);
  // Duration: provider elapsed time first; otherwise only from absolute (UTC) scheduled times.
  const mins = f.durationMinutes ?? minutesBetween(schedDep, schedArr) ?? undefined;
  const durationSource = f.durationMinutes != null ? 'provider' : mins != null ? 'computed from provider UTC times' : null;
  const stops = f.intermediateAirports ?? [];

  const End = ({ p, t, align }: { p: FlightPoint; t: ReturnType<typeof bestTime>; align: 'start' | 'end' }) => {
    const ap = airportInfo(p.iata);
    return (
      <div className={align === 'end' ? 'text-right' : ''}>
        <p className="font-mono text-2xl text-white sm:text-3xl">{t?.r.time ?? '—'}</p>
        <p className="text-[11px] text-haze-500">{t ? `${t.label}${t.r.zoneLabel ? ` · ${t.r.zoneLabel}` : ''}` : 'Time unavailable'}</p>
        <p className="mt-1 font-semibold text-haze-100">{p.iata ?? '—'}</p>
        <p className="text-xs text-haze-400">{ap?.city ?? ''}</p>
      </div>
    );
  };

  return (
    <section className="card p-5 sm:p-6" aria-label="Flight journey">
      <div className="grid grid-cols-[auto_1fr_auto] items-center gap-4 sm:gap-8">
        <End p={f.departure} t={dep} align="start" />
        <div className="min-w-0 text-center">
          <p className="text-xs font-medium text-haze-300">{mins != null ? duration(mins) : 'Duration unavailable'}</p>
          <div className="relative my-3 flex items-center" aria-hidden>
            <span className="h-2.5 w-2.5 rounded-full border-2 border-aero-400 bg-night-900" />
            <span className="h-px flex-1 bg-gradient-to-r from-aero-400 via-cyan-400 to-aero-400" />
            {stops.map((s) => (
              <span key={s} className="contents">
                <span className="h-2 w-2 rounded-full bg-cyan-300" />
                <span className="h-px flex-1 bg-gradient-to-r from-aero-400 via-cyan-400 to-aero-400" />
              </span>
            ))}
            <span className="h-2.5 w-2.5 rounded-full bg-aero-400" />
          </div>
          <p className="text-[11px] text-haze-500">
            {stops.length ? `Via ${stops.join(', ')}` : f.stops === 0 ? 'Nonstop' : f.stops != null ? `${f.stops} stop${f.stops > 1 ? 's' : ''}` : 'Stops unavailable'}
          </p>
        </div>
        <div className="relative">
          <End p={f.arrival} t={arr} align="end" />
          {plus > 0 && <span className="absolute -right-1 -top-3 rounded bg-cyan-400/15 px-1 text-[10px] font-bold text-cyan-300" title="Arrives on a later calendar day (local)">+{plus}</span>}
        </div>
      </div>
      {durationSource && durationSource !== 'provider' && <p className="mt-3 text-center text-[10px] text-haze-500">Duration {durationSource}.</p>}
    </section>
  );
}

export function MetaGrid({ items }: { items: [string, ReactNode | undefined][] }) {
  const shown = items.filter(([, v]) => v != null && v !== '');
  const hidden = items.filter(([, v]) => v == null || v === '').map(([k]) => k);
  return (
    <>
      <dl className="grid gap-x-10 sm:grid-cols-2">
        {shown.map(([k, v]) => <div key={k} className="flex justify-between gap-4 border-b border-white/[0.05] py-2.5 text-sm"><dt className="text-haze-400">{k}</dt><dd className="text-right font-mono text-white">{v}</dd></div>)}
      </dl>
      {hidden.length > 0 && <p className="mt-3 text-[11px] text-haze-500">{hidden.join(', ')}: {UNAVAILABLE}</p>}
    </>
  );
}
