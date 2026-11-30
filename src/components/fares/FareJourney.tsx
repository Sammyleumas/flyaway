import { layovers, legMinutes, type FareLeg } from '../../../shared/fares.ts';
import { findAirline } from '../../data/airlines';
import { findAirport } from '../../data/airports';
import { duration, longDate } from '../../lib/format';
import { hm, ymd } from './fareUtils';

/** Segment-by-segment timeline: flight time per segment, layovers between them, total leg time. */
export function FareJourney({ leg, title }: { leg: FareLeg; title: string }) {
  const lay = layovers(leg);
  const total = legMinutes(leg);
  return (
    <section className="card p-5 sm:p-6" aria-label={title}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="eyebrow">{title}</p>
        <p className="text-sm text-haze-300">Total journey <span className="font-semibold text-white">{total != null ? duration(total) : 'not available'}</span> · {leg.stops === 0 ? 'Direct' : `${leg.stops} stop${leg.stops > 1 ? 's' : ''}`}</p>
      </div>
      <ol className="mt-5">
        {leg.segments.map((s, i) => (
          <li key={i}>
            <div className="grid grid-cols-[18px_1fr] gap-x-4">
              <div className="flex flex-col items-center pt-1.5"><span className="h-3 w-3 rounded-full border-2 border-aero-500 bg-night-900" /><span className="w-px flex-1 bg-aero-500/40" /><span className="h-3 w-3 rounded-full bg-aero-500" /></div>
              <div className="space-y-3 pb-1">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p><span className="font-mono text-lg text-white">{hm(s.departureLocal)}</span> <span className="font-semibold text-haze-100">{s.from ?? '—'}</span>
                    <span className="ml-2 text-xs text-haze-400">{findAirport(s.from ?? undefined)?.name ?? ''}</span></p>
                  <p className="text-xs text-haze-500">{ymd(s.departureLocal) ? longDate(ymd(s.departureLocal)!) : ''}</p>
                </div>
                <div className="rounded-xl bg-night-800 px-3 py-2 text-xs text-haze-300">
                  <span className="font-semibold text-white">{s.carrier ?? ''}{s.flightNumber ?? ''}</span>
                  {s.carrier && <> · {findAirline(s.carrier)?.name ?? s.carrier}</>}
                  {s.aircraft && <> · {s.aircraft}</>}
                  <> · Flight time {s.durationMinutes != null ? duration(s.durationMinutes) : 'not available'}</>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p><span className="font-mono text-lg text-white">{hm(s.arrivalLocal)}</span> <span className="font-semibold text-haze-100">{s.to ?? '—'}</span>
                    <span className="ml-2 text-xs text-haze-400">{findAirport(s.to ?? undefined)?.name ?? ''}</span></p>
                  <p className="text-xs text-haze-500">{ymd(s.arrivalLocal) ? longDate(ymd(s.arrivalLocal)!) : ''}</p>
                </div>
              </div>
            </div>
            {i < lay.length && (
              <div className="my-3 ml-[34px] rounded-xl border border-dashed border-white/[0.15] px-3 py-2 text-xs text-haze-300">
                Layover in <span className="font-semibold text-white">{lay[i].at ?? 'connecting airport'}</span>: {lay[i].minutes != null ? duration(lay[i].minutes!) : 'duration not available'}
                {lay[i].changesAirport && <span className="ml-1 font-semibold text-amber-700"> · change of airport</span>}
              </div>
            )}
          </li>
        ))}
      </ol>
      <p className="mt-3 text-[11px] text-haze-500">Times are local to each airport, as supplied by the provider. Layovers are calculated from provider UTC times.</p>
    </section>
  );
}
