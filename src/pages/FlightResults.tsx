import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { flightIdentity, type Flight } from '../../shared/flight.ts';
import { SearchForm, type SearchValues } from '../components/SearchForm';
import { FlightCard } from '../components/FlightCard';
import { FlightSkeleton, Panel } from '../components/States';
import { FareResults } from '../components/FareResults';
import { saveSearch } from '../lib/userData';
import { alertHref } from '../components/fares/fareUtils';
import { Link } from 'react-router-dom';
import { FlyawayApiError, searchFlights } from '../lib/api';
import type { ApiError } from '../../shared/flight.ts';
import { findAirport } from '../data/airports';
import { longDate } from '../lib/format';

type Sort = 'departure' | 'duration' | 'arrival';

function useLeg(from: string, to: string, date: string, enabled: boolean, attempt: number) {
  const [flights, setFlights] = useState<Flight[]>([]);
  const [next, setNext] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [fetchedAt, setFetchedAt] = useState<string>();
  const [total, setTotal] = useState<number>();
  // Cursors already requested — guards against an upstream loop returning a page we've seen.
  const seenCursors = useRef(new Set<string>());

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setLoading(true); setError(null); setFlights([]); setNext(undefined); setTotal(undefined);
    seenCursors.current = new Set();
    searchFlights({ from, to, date })
      .then((p) => { if (!cancelled) { setFlights(dedupeFlights([], p.flights)); setNext(p.next); setFetchedAt(p.fetchedAt); setTotal(p.totalCount); } })
      .catch((e) => { if (!cancelled) setError(e instanceof FlyawayApiError ? e.info : { error: String(e), code: 'upstream_unavailable' }); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [from, to, date, enabled, attempt]);

  const loadMore = useCallback(async () => {
    if (!next || seenCursors.current.has(next)) { setNext(undefined); return; }
    seenCursors.current.add(next);
    setMore(true);
    try {
      const p = await searchFlights({ cursor: next });
      setFlights((f) => dedupeFlights(f, p.flights));
      // Stop if OAG returns no next link, or one we've already followed.
      setNext(p.next && !seenCursors.current.has(p.next) ? p.next : undefined);
    } catch (e) {
      setError(e instanceof FlyawayApiError ? e.info : { error: String(e), code: 'upstream_unavailable' });
    } finally { setMore(false); }
  }, [next]);

  return { flights, next, loading, more, error, fetchedAt, total, loadMore };
}

/** Append only flights not already shown (by OAG schedule instance key, or flight+route+time). */
function dedupeFlights(existing: Flight[], incoming: Flight[]): Flight[] {
  const seen = new Set(existing.map(flightIdentity));
  const out = [...existing];
  for (const f of incoming) { const id = flightIdentity(f); if (!seen.has(id)) { seen.add(id); out.push(f); } }
  return out;
}

function sortFlights(list: Flight[], s: Sort) {
  const key = (f: Flight) =>
    s === 'duration' ? f.durationMinutes ?? Infinity : s === 'arrival' ? f.arrival.times.scheduled ?? '~' : f.departure.times.scheduled ?? '~';
  return [...list].sort((a, b) => { const x = key(a), y = key(b); return x < y ? -1 : x > y ? 1 : 0; });
}

function ErrorPanel({ e, onRetry }: { e: ApiError; onRetry: () => void }) {
  // User-facing copy is fixed per error class; server messages are shown only for input validation.
  const copy: Record<ApiError['code'], [string, string?]> = {
    not_configured: ['Flight data service not configured', 'The OAG API key has not been set on the server (OAG_API_KEY).'],
    unauthorized: ['Flight data service authentication failed.', 'The OAG key was rejected, or the subscription has expired or does not include this search.'],
    rate_limited: ['Flight search is temporarily limited. Please try again shortly.'],
    upstream_unavailable: ["We couldn't connect to the flight data service."],
    timeout: ["We couldn't connect to the flight data service.", 'The request timed out.'],
    upstream_error: ["We couldn't connect to the flight data service.", 'The service returned an error.'],
    invalid_response: ['The flight data service returned an unexpected response.'],
    bad_request: ['Search could not be processed', e.error],
    not_found: ['No matching flights were returned for your search.'],
  };
  const [title, body] = copy[e.code] ?? ['Something went wrong'];
  const retryable = e.code !== 'not_configured' && e.code !== 'bad_request' && e.code !== 'not_found';
  return (
    <Panel icon={e.code === 'not_configured' || e.code === 'unauthorized' ? 'lock' : e.code === 'not_found' ? 'empty' : 'error'} title={title}
      action={retryable ? <button onClick={onRetry} className="btn-ghost">Try again</button> : undefined}>
      {body && <p>{body}</p>}
      <p className="mt-2 text-xs text-haze-500">FLYAWAY only shows real flight data, so no results are displayed.</p>
    </Panel>
  );
}

function Leg({ title, from, to, date, enabled }: { title: string; from: string; to: string; date: string; enabled: boolean }) {
  const [attempt, setAttempt] = useState(0);
  const leg = useLeg(from, to, date, enabled, attempt);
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
          <p className="text-sm text-haze-400">{longDate(date)}{!leg.loading && !leg.error
            ? ` · showing ${leg.flights.length}${leg.total != null ? ` of ${leg.total}` : leg.next ? '+' : ''} flight${(leg.total ?? leg.flights.length) === 1 ? '' : 's'}` : ''}</p>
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
        <div className="space-y-3" role="status" aria-live="polite">
          <p className="text-sm font-medium text-haze-200">Searching available flights...</p>
          <div className="relative h-0.5 overflow-hidden rounded bg-white/5"><div className="absolute h-full w-1/3 animate-fly bg-gradient-to-r from-transparent via-cyan-400 to-transparent" /></div>
          {[0, 1, 2, 3].map((i) => <FlightSkeleton key={i} />)}
        </div>
      )}
      {!leg.loading && leg.error && leg.flights.length === 0 && <ErrorPanel e={leg.error} onRetry={() => setAttempt((a) => a + 1)} />}
      {!leg.loading && !leg.error && leg.flights.length === 0 && (
        <Panel icon="empty" title="No matching flights were returned for your search.">Try a nearby date, or another airport serving the same city.</Panel>
      )}
      {list.length > 0 && (
        <div className="grid gap-3 lg:grid-cols-2">{list.map((f, i) => <FlightCard key={`${f.key ?? i}-${f.carrierIata}${f.flightNumber}`} f={f} index={i} />)}</div>
      )}
      {leg.next && !leg.loading && (
        <div className="mt-6 text-center">
          <button onClick={leg.loadMore} disabled={leg.more} className="btn-ghost" aria-busy={leg.more}>{leg.more ? 'Searching available flights...' : 'Load more flights'}</button>
        </div>
      )}
      {leg.error && leg.flights.length > 0 && <p className="mt-4 text-center text-sm text-rose-600">{leg.error.error}</p>}
      {leg.fetchedAt && !leg.loading && <p className="mt-6 text-center text-[11px] text-haze-500">Source: OAG · retrieved {new Date(leg.fetchedAt).toLocaleTimeString()} · times are local to each airport</p>}
    </section>
  );
}

export default function FlightResults() {
  const [p, setP] = useSearchParams();
  const tab = p.get('view') === 'schedules' ? 'schedules' : 'prices';
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const setTab = (t: 'prices' | 'schedules') => setP((q) => { const n = new URLSearchParams(q); n.set('view', t); return n; }, { replace: true });
  const v: SearchValues = {
    from: (p.get('from') ?? '').toUpperCase(), to: (p.get('to') ?? '').toUpperCase(), date: p.get('date') ?? '',
    trip: p.get('trip') === 'return' ? 'return' : 'oneway', ret: p.get('ret') ?? '', pax: Number(p.get('pax') ?? 1) || 1, cabin: p.get('cabin') ?? 'economy',
    children: Number(p.get('children') ?? 0) || 0, infSeat: Number(p.get('infSeat') ?? 0) || 0, infLap: Number(p.get('infLap') ?? 0) || 0,
  };
  const valid = /^[A-Z]{3}$/.test(v.from) && /^[A-Z]{3}$/.test(v.to) && /^\d{4}-\d{2}-\d{2}$/.test(v.date);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <SearchForm compact initial={v} key={[v.from, v.to, v.date, v.ret, v.trip, v.pax, v.children, v.infSeat, v.infLap, v.cabin].join('|')} />
      {!valid ? <div className="mt-10"><Panel icon="info" title="Start a search">Choose departure and arrival airports and a date.</Panel></div> : (
        <>
          <div className="mt-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="flex items-center gap-2.5 text-2xl font-extrabold text-white">
                <svg viewBox="0 0 24 24" className="h-6 w-6 text-navy-900" fill="currentColor" aria-hidden><path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z" /></svg>
                Search Results
              </h1>
              <p className="text-sm text-haze-400">Showing flights from {findAirport(v.from)?.city ?? v.from} to {findAirport(v.to)?.city ?? v.to}</p>
              <div className="mt-2 flex flex-wrap gap-2 text-xs">
                <button className="rounded-full px-3 py-1 font-semibold text-haze-300 ring-1 ring-white/[0.15] hover:text-aero-600" onClick={() => setSavedMsg(({ saved: 'Search saved', duplicate: 'Already saved', failed: 'Saved for this session only' } as const)[saveSearch({ trip: v.trip, from: v.from, to: v.to, date: v.date, ret: v.trip === 'return' ? v.ret : undefined, adults: v.pax, children: v.children, infSeat: v.infSeat, infLap: v.infLap, cabin: v.cabin })])}>{savedMsg ?? '☆ Save search'}</button>
                <Link to={alertHref({ origin: v.from, destination: v.to, departureDate: v.date, ...(v.trip === 'return' && v.ret ? { returnDate: v.ret } : {}), adults: v.pax, children: v.children, infantsInSeat: v.infSeat, infantsOnLap: v.infLap, cabinClass: v.cabin as 'economy', currency: '' })} className="rounded-full px-3 py-1 font-semibold text-haze-300 ring-1 ring-white/[0.15] hover:text-aero-600">🔔 Price alert for this route</Link>
              </div>
            </div>
            <div role="tablist" className="flex rounded-full border border-white/[0.12] bg-night-900 p-1 text-xs font-semibold">
              {(['prices', 'schedules'] as const).map((t) => (
                <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
                  className={`rounded-full px-4 py-1.5 transition ${tab === t ? 'bg-navy-900 text-snow' : 'text-haze-300 hover:text-white'}`}>
                  {t === 'prices' ? 'Prices & booking' : 'Schedules & status'}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-6">
            {tab === 'prices' ? (
              <FareResults origin={v.from} destination={v.to} date={v.date} ret={v.trip === 'return' ? v.ret || undefined : undefined}
                adults={v.pax} children={v.children} infantsInSeat={v.infSeat} infantsOnLap={v.infLap} cabin={v.cabin} />
            ) : (
              <div className="space-y-16">
                <p className="rounded-xl border border-white/[0.08] bg-night-900 px-4 py-3 text-xs text-haze-400">Scheduled flights and operational status from OAG. Schedules don't indicate seat availability; see Prices &amp; booking for fares.</p>
                <Leg title="Outbound" from={v.from} to={v.to} date={v.date} enabled />
                {v.trip === 'return' && v.ret && <Leg title="Return" from={v.to} to={v.from} date={v.ret} enabled />}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
