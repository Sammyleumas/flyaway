import { useEffect, useMemo, useState } from 'react';
import type { ApiError } from '../../shared/flight.ts';
import type { BookingLinksResponse, FareLeg, FareOffer, FareSearchResponse } from '../../shared/fares.ts';
import { findAirline } from '../data/airlines';
import { FlyawayApiError } from '../lib/api';
import { getBookingLinks, searchFares } from '../lib/faresApi';
import { duration } from '../lib/format';
import { AirlineBadge } from './FlightCard';
import { FlightSkeleton, Panel } from './States';

const money = (p: FareOffer['price']) => {
  if (!p) return null;
  try { return p.currency ? new Intl.NumberFormat(undefined, { style: 'currency', currency: p.currency, maximumFractionDigits: 0 }).format(p.amount) : p.amount.toLocaleString(); }
  catch { return `${p.amount.toLocaleString()} ${p.currency ?? ''}`; }
};
// Fare times are shown exactly as the provider supplied them (airport-local).
const hm = (v: string | null) => v?.match(/T?(\d{2}:\d{2})/)?.[1] ?? '—';
const ymd = (v: string | null) => v?.match(/^(\d{4}-\d{2}-\d{2})/)?.[1] ?? null;

function LegRow({ leg, label }: { leg: FareLeg; label: string }) {
  const first = leg.segments[0], last = leg.segments[leg.segments.length - 1];
  const mins = leg.durationMinutes ?? (leg.segments.every((s) => s.durationMinutes != null) && leg.segments.length === 1 ? leg.segments[0].durationMinutes : null);
  const d0 = ymd(first.departureLocal), d1 = ymd(last.arrivalLocal);
  const plus = d0 && d1 ? Math.round((Date.parse(d1) - Date.parse(d0)) / 864e5) : 0;
  const via = leg.segments.slice(0, -1).map((s) => s.to).filter(Boolean).join(', ');
  return (
    <div className="grid grid-cols-[auto_1fr_auto] items-center gap-3 sm:gap-5">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-wider text-haze-500">{label}</p>
        <p className="font-mono text-xl font-medium text-white">{hm(first.departureLocal)}</p>
        <p className="text-xs font-semibold text-haze-300">{first.from ?? '—'}</p>
      </div>
      <div className="text-center">
        <p className="text-xs text-haze-400">{mins != null ? duration(mins) : ''}</p>
        <div className="my-1 h-px bg-gradient-to-r from-aero-500/30 via-aero-500 to-aero-500/30" />
        <p className="text-[11px] text-haze-500">{leg.stops === 0 ? 'Direct' : `${leg.stops} stop${leg.stops > 1 ? 's' : ''}${via ? ` · ${via}` : ''}`}</p>
      </div>
      <div className="relative text-right">
        <p className="text-[10px] text-transparent">.</p>
        <p className="font-mono text-xl font-medium text-white">{hm(last.arrivalLocal)}</p>
        <p className="text-xs font-semibold text-haze-300">{last.to ?? '—'}</p>
        {plus > 0 && <span className="absolute -right-1 top-3 text-[10px] font-bold text-cyan-400">+{plus}</span>}
      </div>
    </div>
  );
}

function BookingOptions({ id }: { id: string }) {
  const [state, setState] = useState<{ data?: BookingLinksResponse; error?: string; loading: boolean }>({ loading: true });
  useEffect(() => {
    getBookingLinks(id).then((data) => setState({ data, loading: false })).catch((e) => setState({ loading: false, error: e instanceof FlyawayApiError ? e.info.error : 'Could not load booking options.' }));
  }, [id]);
  if (state.loading) return <p className="text-sm text-haze-400">Finding booking options…</p>;
  if (state.error) return <p className="text-sm text-rose-600">{state.error}</p>;
  if (!state.data?.links.length) return <p className="text-sm text-haze-400">No booking options were returned for this fare.</p>;
  return (
    <div>
      <ul className="divide-y divide-white/[0.08]">
        {state.data.links.map((l, i) => (
          <li key={i} className="flex items-center justify-between gap-3 py-2.5">
            <span className="min-w-0 text-sm"><span className="font-semibold text-white">{l.provider}</span>
              {(l.fareName || l.providerType) && <span className="block text-xs text-haze-400">{[l.fareName, l.providerType].filter(Boolean).join(' · ')}</span>}</span>
            <span className="flex items-center gap-3">
              {l.price && <span className="font-mono text-sm text-white">{money(l.price)}</span>}
              <a href={l.url} target="_blank" rel="noopener noreferrer nofollow" className="btn-primary !px-3.5 !py-2 text-xs">Book on {l.provider} ↗</a>
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[11px] text-haze-500">You'll book directly with the provider. Check traveller details, baggage, fare rules and the final price on their site. FLYAWAY doesn't sell tickets.</p>
    </div>
  );
}

function FareCard({ o, index }: { o: FareOffer; index: number }) {
  const [open, setOpen] = useState(false);
  const main = o.carriers[0];
  const name = o.carriers.map((c) => findAirline(c)?.name ?? c).join(' + ') || 'Airline unavailable';
  const flights = [...o.outbound.segments, ...(o.inbound?.segments ?? [])].map((s) => `${s.carrier ?? ''}${s.flightNumber ?? ''}`).filter((x) => x.length > 2);
  return (
    <div className="card p-5 animate-rise" style={{ animationDelay: `${Math.min(index, 10) * 40}ms` }}>
      <div className="flex flex-col gap-5 lg:flex-row lg:items-center">
        <div className="flex items-center gap-3 lg:w-56">
          <AirlineBadge iata={main ?? undefined} />
          <div className="min-w-0"><p className="truncate font-semibold text-white">{name}</p><p className="truncate font-mono text-xs text-haze-400">{flights.join(' · ')}</p></div>
        </div>
        <div className="flex-1 space-y-3">
          <LegRow leg={o.outbound} label="Depart" />
          {o.inbound && <LegRow leg={o.inbound} label="Return" />}
        </div>
        <div className="flex items-center justify-between gap-4 border-t border-white/[0.08] pt-4 lg:w-48 lg:flex-col lg:items-end lg:border-0 lg:pt-0">
          <div className="lg:text-right">
            <p className="text-2xl font-extrabold text-white">{money(o.price) ?? <span className="text-sm font-medium text-haze-400">Price unavailable</span>}</p>
            <p className="text-[11px] text-haze-500">{o.inbound ? 'round trip' : 'one way'}{o.cabinClass ? ` · ${o.cabinClass.replace('_', ' ')}` : ''}</p>
          </div>
          <button onClick={() => setOpen(!open)} aria-expanded={open} className="btn-primary !py-2.5">{open ? 'Hide options' : 'View deals'}</button>
        </div>
      </div>
      {o.requiresSelfTransfer && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">Self-transfer: you collect bags and re-check in between flights. Missed connections may not be protected.</p>}
      {open && <div className="mt-4 border-t border-white/[0.08] pt-4"><BookingOptions id={o.id} /></div>}
    </div>
  );
}

type Sort = 'price' | 'duration' | 'departure';
const totalMins = (o: FareOffer) => (o.outbound.durationMinutes ?? Infinity) + (o.inbound?.durationMinutes ?? 0);

export function FareResults({ origin, destination, date, ret, adults, cabin }: { origin: string; destination: string; date: string; ret?: string; adults: number; cabin: string }) {
  const [data, setData] = useState<FareSearchResponse | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [sort, setSort] = useState<Sort>('price');
  const [stops, setStops] = useState<'all' | '0' | '1' | '2'>('all');

  useEffect(() => {
    let cancel = false;
    setLoading(true); setError(null);
    searchFares({ origin, destination, date, ret, adults, cabin })
      .then((d) => { if (!cancel) setData(d); })
      .catch((e) => { if (!cancel) setError(e instanceof FlyawayApiError ? e.info : { error: String(e), code: 'upstream_unavailable' }); })
      .finally(() => { if (!cancel) setLoading(false); });
    return () => { cancel = true; };
  }, [origin, destination, date, ret, adults, cabin, attempt]);

  const list = useMemo(() => {
    const xs = (data?.offers ?? []).filter((o) => stops === 'all' || (stops === '2' ? o.outbound.stops >= 2 : o.outbound.stops === Number(stops)));
    const k = (o: FareOffer) => (sort === 'price' ? o.price?.amount ?? Infinity : sort === 'duration' ? totalMins(o) : o.outbound.segments[0].departureLocal ?? '~');
    return [...xs].sort((a, b) => (k(a) < k(b) ? -1 : k(a) > k(b) ? 1 : 0));
  }, [data, sort, stops]);

  if (loading) return <div className="space-y-3" role="status" aria-live="polite"><p className="text-sm font-medium text-haze-300">Searching fares…</p>{[0, 1, 2].map((i) => <FlightSkeleton key={i} />)}</div>;
  if (error) return <Panel icon={error.code === 'not_configured' || error.code === 'unauthorized' ? 'lock' : 'error'} title={error.error}
    action={error.code !== 'not_configured' && error.code !== 'bad_request' ? <button className="btn-ghost" onClick={() => setAttempt((a) => a + 1)}>Try again</button> : undefined}>
    No prices are shown because FLYAWAY only displays real fare quotes.</Panel>;
  if (!data?.offers.length) return <Panel icon="empty" title="No fares were returned for this search.">Try nearby dates, another airport or a different cabin.</Panel>;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {(['all', '0', '1', '2'] as const).map((s) => (
          <button key={s} onClick={() => setStops(s)} className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${stops === s ? 'bg-aero-500 text-snow' : 'border border-white/[0.12] bg-night-900 text-haze-300 hover:text-white'}`}>
            {s === 'all' ? 'All' : s === '0' ? 'Direct' : s === '1' ? '1 stop' : '2+ stops'}
          </button>
        ))}
        <label className="ml-auto flex items-center gap-2 text-xs text-haze-400">Sort by
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="rounded-full border border-white/[0.12] bg-night-900 px-3 py-1.5 font-semibold text-white outline-none">
            <option value="price">Price</option><option value="duration">Duration</option><option value="departure">Departure time</option>
          </select>
        </label>
      </div>
      {list.length === 0 ? <Panel icon="empty" title="No fares match this filter." /> : <div className="space-y-3">{list.map((o, i) => <FareCard key={o.id} o={o} index={i} />)}</div>}
      <p className="mt-5 text-center text-[11px] text-haze-500">
        Prices from Ignav for {adults} {adults === 1 ? 'adult' : 'adults'}, quoted at {new Date(data.fetchedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}. Fares change often; the final price is confirmed on the booking site. Times are local to each airport.
      </p>
    </div>
  );
}
