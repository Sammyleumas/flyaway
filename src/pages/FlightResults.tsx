import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { Flight } from '../../supabase/functions/_shared/flight.ts';
import { SearchForm, type SearchValues } from '../components/SearchForm';
import { FlightCard } from '../components/FlightCard';
import { FlightSkeleton, Panel } from '../components/States';
import { FlyawayApiError, searchFlights } from '../lib/api';
import type { ApiError } from '../../supabase/functions/_shared/flight.ts';
import { findAirport } from '../data/airports';
import { longDate } from '../lib/format';

type Sort = 'departure' | 'duration' | 'arrival';

function useLeg(from: string, to: string, date: string, enabled: boolean) {
  const [flights, setFlights] = useState<Flight[]>([]);
  const [next, setNext] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [fetchedAt, setFetchedAt] = useState<string>();

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setLoading(true); setError(null); setFlights([]); setNext(undefined);
    searchFlights({ from, to, date })
      .then((p) => { if (!cancelled) { setFlights(p.flights); setNext(p.next); setFetchedAt(p.fetchedAt); } })
      .catch((e) => { if (!cancelled) setError(e instanceof FlyawayApiError ? e.info : { error: String(e), code: 'upstream_unavailable' }); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [from, to, date, enabled]);

  const loadMore = useCallback(async () => {
    if (!next) return;
    setMore(true);
    try {
      const p = await searchFlights({ cursor: next });
      setFlights((f) => [...f, ...p.flights]); setNext(p.next);
    } catch (e) {
      setError(e instanceof FlyawayApiError ? e.info : { error: String(e), code: 'upstream_unavailable' });
    } finally { setMore(false); }
  }, [next]);

  return { flights, next, loading, more, error, fetchedAt, loadMore };
}

function sortFlights(list: Flight[], s: Sort) {
  const key = (f: Flight) =>
    s === 'duration' ? f.durationMinutes ?? Infinity : s === 'arrival' ? f.arrival.times.scheduled ?? '~' : f.departure.times.scheduled ?? '~';
  return [...list].sort((a, b) => { const x = key(a), y = key(b); return x < y ? -1 : x > y ? 1 : 0; });
}

function ErrorPanel({ e }: { e: ApiError }) {
  const titles: Record<ApiError['code'], string> = {
    not_configured: 'Flight data service not configured',
    unauthorized: 'Flight data subscription rejected the request',
    rate_limited: 'Too many requests',
    upstream_unavailable: 'Flight data service unavailable',
    upstream_error: 'Flight data service error',
    invalid_response: 'Unexpected response from flight data service',
    bad_request: 'Search could not be processed',
    not_found: 'No flights found',
  };
  return (
    <Panel icon={e.code === 'not_configured' || e.code === 'unauthorized' ? 'lock' : 'error'} title={titles[e.code] ?? 'Something went wrong'}
      action={<button onClick={() => location.reload()} className="btn-ghost">Try again</button>}>
      <p>{e.error}</p>
      {e.status && <p className="mt-2 font-mono text-xs text-haze-500">Upstream HTTP {e.status}</p>}
      <p className="mt-2 text-xs text-haze-500">No results are shown because FLYAWAY only displays real flight data.</p>
    </Panel>
  );
}

function Leg({ title, from, to, date, enabled }: { title: string; from: string; to: string; date: string; enabled: boolean }) {
  const leg = useLeg(from, to, date, enabled);
  const [sort, setSort] = useState<Sort>('departure');
  const [nonstop, setNonstop] = useState(false);
  const list = useMemo(() => sortFlights(leg.flights.filter((f) => !nonstop || f.stops === 0), sort), [leg.flights, sort, nonstop]);

  return (
    <section>
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">{title}</p>
          <h2 className="mt-2 text-2xl font-extrabold text-white">
            {findAirport(from)?.city ?? from} <span className="text-aero-400">→</span> {findAirport(to)?.city ?? to}
          </h2>
          <p className="text-sm text-haze-400">{longDate(date)}{!leg.loading && !leg.error ? ` · ${leg.flights.length} flight${leg.flights.length === 1 ? '' : 's'}${leg.next ? '+' : ''}` : ''}</p>
        </div>
        {leg.flights.length > 0 && (
          <div className="flex items-center gap-2 text-xs">
            <label className="flex items-center gap-2 rounded-full border border-white/10 px-3 py-1.5 text-haze-300">
              <input type="checkbox" checked={nonstop} onChange={(e) => setNonstop(e.target.checked)} className="accent-aero-500" /> Nonstop
            </label>
            <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="rounded-full border border-white/10 bg-transparent px-3 py-1.5 font-semibold text-white outline-none">
              <option className="bg-night-900" value="departure">Earliest departure</option>
              <option className="bg-night-900" value="arrival">Earliest arrival</option>
              <option className="bg-night-900" value="duration">Shortest duration</option>
            </select>
          </div>
        )}
      </div>

      {leg.loading && (
        <div className="space-y-3" role="status" aria-label="Loading flights">
          <div className="relative h-0.5 overflow-hidden rounded bg-white/5"><div className="absolute h-full w-1/3 animate-fly bg-gradient-to-r from-transparent via-cyan-400 to-transparent" /></div>
          {[0, 1, 2, 3].map((i) => <FlightSkeleton key={i} />)}
        </div>
      )}
      {!leg.loading && leg.error && leg.flights.length === 0 && <ErrorPanel e={leg.error} />}
      {!leg.loading && !leg.error && leg.flights.length === 0 && (
        <Panel icon="empty" title="No scheduled flights found">OAG returned no flights for this route and date. Try a nearby date or a different airport in the same city.</Panel>
      )}
      {list.length > 0 && (
        <div className="grid gap-3 lg:grid-cols-2">{list.map((f, i) => <FlightCard key={`${f.key ?? i}-${f.carrierIata}${f.flightNumber}`} f={f} index={i} />)}</div>
      )}
      {leg.next && !leg.loading && (
        <div className="mt-6 text-center">
          <button onClick={leg.loadMore} disabled={leg.more} className="btn-ghost">{leg.more ? 'Loading…' : 'Load more flights'}</button>
        </div>
      )}
      {leg.error && leg.flights.length > 0 && <p className="mt-4 text-center text-sm text-rose-300">{leg.error.error}</p>}
      {leg.fetchedAt && !leg.loading && <p className="mt-6 text-center text-[11px] text-haze-500">Source: OAG · retrieved {new Date(leg.fetchedAt).toLocaleTimeString()} · times are local to each airport</p>}
    </section>
  );
}

export default function FlightResults() {
  const [p] = useSearchParams();
  const v: SearchValues = {
    from: (p.get('from') ?? '').toUpperCase(), to: (p.get('to') ?? '').toUpperCase(), date: p.get('date') ?? '',
    trip: p.get('trip') === 'return' ? 'return' : 'oneway', ret: p.get('ret') ?? '', pax: Number(p.get('pax') ?? 1) || 1, cabin: p.get('cabin') ?? 'economy',
  };
  const valid = /^[A-Z]{3}$/.test(v.from) && /^[A-Z]{3}$/.test(v.to) && /^\d{4}-\d{2}-\d{2}$/.test(v.date);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <SearchForm compact initial={v} key={p.toString()} />
      <div className="mt-4 rounded-xl border border-white/[0.06] bg-night-900/50 px-4 py-3 text-xs text-haze-400">
        Showing scheduled flights and status. Fares for {v.pax} {v.pax === 1 ? 'passenger' : 'passengers'} in {v.cabin.replace('_', ' ')} require a fares provider and are not yet available — FLYAWAY never estimates prices.
      </div>
      <div className="mt-10 space-y-16">
        {!valid ? <Panel icon="info" title="Start a search">Choose departure and arrival airports and a date.</Panel> : (
          <>
            <Leg title="Outbound" from={v.from} to={v.to} date={v.date} enabled />
            {v.trip === 'return' && v.ret && <Leg title="Return" from={v.to} to={v.from} date={v.ret} enabled />}
          </>
        )}
      </div>
    </div>
  );
}
