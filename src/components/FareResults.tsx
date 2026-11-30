import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ApiError } from '../../shared/flight.ts';
import type { BookingLinksResponse, FareLeg, FareOffer, FareSearchResponse } from '../../shared/fares.ts';
import { legMinutes } from '../../shared/fares.ts';
import { findAirline } from '../data/airlines';
import { FlyawayApiError } from '../lib/api';
import { getBookingLinks, searchFares, type FareParams } from '../lib/faresApi';
import { duration } from '../lib/format';
import { AirlineBadge } from './FlightCard';
import { FlightSkeleton, Panel } from './States';
import { BookingOptions, PriceStatusBadge } from './fares/BookingOptions';
import { alertHref, applyFilters, BUCKETS, criteriaFrom, dayPlus, emptyFilters, money, hm, SORTS, sortOffers, stashOffer, type Filters, type SortKey, type TimeBucket } from './fares/fareUtils';
import { isFareSaved, saveFare } from '../lib/userData';

const errOf = (e: unknown): ApiError => (e instanceof FlyawayApiError ? e.info : { error: "We couldn't connect to the fare service.", code: 'upstream_unavailable' });

function LegRow({ leg, label }: { leg: FareLeg; label: string }) {
  const first = leg.segments[0], last = leg.segments[leg.segments.length - 1];
  const mins = legMinutes(leg), plus = dayPlus(leg);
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
        <p className="text-[10px] text-transparent" aria-hidden>.</p>
        <p className="font-mono text-xl font-medium text-white">{hm(last.arrivalLocal)}</p>
        <p className="text-xs font-semibold text-haze-300">{last.to ?? '—'}</p>
        {plus > 0 && <span className="absolute -right-1 top-3 text-[10px] font-bold text-cyan-400" title="Arrives on a later day">+{plus}</span>}
      </div>
    </div>
  );
}

function bagsText(o: FareOffer) {
  if (!o.bags) return null;
  const parts = [o.bags.carryOn != null && `${o.bags.carryOn} carry-on`, o.bags.checked != null && `${o.bags.checked} checked`].filter(Boolean);
  return parts.length ? `Bags: ${parts.join(' · ')}` : null;
}

function FareCard({ o, index, fetchedAt, params }: { o: FareOffer; index: number; fetchedAt: string; params: FareParams }) {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(() => isFareSaved(o));
  const crit = criteriaFrom(params, o.price?.currency);
  const [links, setLinks] = useState<{ data?: BookingLinksResponse; error?: ApiError; loading?: boolean }>({});
  const name = o.carriers.map((c) => findAirline(c)?.name ?? c).join(' + ') || 'Airline not available';
  const flights = [...o.outbound.segments, ...(o.inbound?.segments ?? [])].map((s) => `${s.carrier ?? ''}${s.flightNumber ?? ''}`).filter((x) => x.length > 2);
  const toggle = () => {
    setOpen(!open);
    if (!open && !links.data && !links.loading) {
      setLinks({ loading: true });
      getBookingLinks(o.id).then((data) => setLinks({ data })).catch((e) => setLinks({ error: errOf(e) }));
    }
  };
  const bags = bagsText(o);
  return (
    <article className="card p-5" data-index={index} aria-label={`${name}, ${money(o.price) ?? 'price not available'}`}>
      <div className="flex flex-col gap-5 lg:flex-row lg:items-center">
        <div className="flex items-center gap-3 lg:w-56">
          <AirlineBadge iata={o.carriers[0]} />
          <div className="min-w-0"><p className="truncate font-semibold text-white">{name}</p><p className="truncate font-mono text-xs text-haze-400">{flights.join(' · ')}</p></div>
        </div>
        <div className="flex-1 space-y-3">
          <LegRow leg={o.outbound} label="Depart" />
          {o.inbound && <LegRow leg={o.inbound} label="Return" />}
        </div>
        <div className="flex items-center justify-between gap-4 border-t border-white/[0.08] pt-4 lg:w-52 lg:flex-col lg:items-end lg:border-0 lg:pt-0">
          <div className="lg:text-right">
            <p className="text-2xl font-extrabold text-white">{money(o.price) ?? <span className="text-sm font-medium text-haze-400">Price not available</span>}</p>
            <p className="mb-1 text-[11px] text-haze-500">{o.inbound ? 'round trip' : 'one way'} · total{o.cabinClass ? ` · ${o.cabinClass.replace('_', ' ')}` : ''}</p>
            <PriceStatusBadge status={o.price?.status} />
          </div>
          <div className="flex flex-col gap-2 sm:flex-row lg:flex-col">
            <Link to={`/fare/${encodeURIComponent(o.id)}`} onClick={() => stashOffer(o, fetchedAt, crit)} className="btn-ghost !py-2 text-xs">VIEW FLIGHT DETAILS</Link>
            <button onClick={toggle} aria-expanded={open} className="btn-primary !py-2 text-xs">{open ? 'Hide booking options' : 'Booking options'}</button>
          </div>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
        <button onClick={() => { const r = saveFare(o, crit, fetchedAt, links.data?.links[0]?.provider ?? null); setSaved(r !== 'failed' || isFareSaved(o)); }} disabled={saved} aria-pressed={saved}
          className={`rounded-full px-2.5 py-1 font-semibold ring-1 ${saved ? 'bg-aero-500/10 text-aero-600 ring-aero-500/30' : 'text-haze-300 ring-white/[0.15] hover:text-aero-600'}`}>{saved ? '★ Saved' : '☆ Save'}</button>
        <Link to={alertHref(crit, o.price, o.id)} className="rounded-full px-2.5 py-1 font-semibold text-haze-300 ring-1 ring-white/[0.15] hover:text-aero-600">🔔 Price alert</Link>
      </div>
      {(bags || o.requiresSelfTransfer) && (
        <div className="mt-2 flex flex-wrap gap-2 text-[11px]">
          {bags && <span className="rounded-full bg-night-800 px-2.5 py-1 text-haze-300">{bags}</span>}
          {o.requiresSelfTransfer && <span className="rounded-full bg-amber-50 px-2.5 py-1 font-semibold text-amber-800" title="You collect and re-check bags between flights; missed connections may not be protected">Self-transfer</span>}
        </div>
      )}
      {open && (
        <div className="mt-4 border-t border-white/[0.08] pt-4">
          {links.loading && <p className="text-sm text-haze-400">Checking booking options with the provider…</p>}
          {links.error && <p className="text-sm text-rose-600">{links.error.code === 'not_found' ? 'This fare is no longer available. Please search again.' : links.error.error}</p>}
          {links.data && <BookingOptions data={links.data} />}
        </div>
      )}
    </article>
  );
}

function Chip({ on, children, onClick }: { on: boolean; children: React.ReactNode; onClick: () => void }) {
  return <button type="button" onClick={onClick} aria-pressed={on} className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${on ? 'bg-aero-500 text-snow' : 'border border-white/[0.12] bg-night-900 text-haze-300 hover:text-white'}`}>{children}</button>;
}

function FilterPanel({ offers, f, setF }: { offers: FareOffer[]; f: Filters; setF: (f: Filters) => void }) {
  const airlines = useMemo(() => [...new Set(offers.flatMap((o) => o.carriers))].sort(), [offers]);
  const prices = offers.map((o) => o.price?.amount).filter((x): x is number => x != null);
  const lo = prices.length ? Math.floor(Math.min(...prices)) : 0, hi = prices.length ? Math.ceil(Math.max(...prices)) : 0;
  const currency = offers.find((o) => o.price?.currency)?.price?.currency ?? null;
  const mixedCurrency = new Set(offers.map((o) => o.price?.currency).filter(Boolean)).size > 1;
  const cabins = [...new Set(offers.map((o) => o.cabinClass).filter((c): c is string => !!c))];
  const stopsPresent = new Set(offers.map((o) => String(Math.min(o.outbound.stops, 2))));
  const toggle = <T,>(set: Set<T>, v: T) => { const n = new Set(set); if (n.has(v)) n.delete(v); else n.add(v); return n; };
  return (
    <aside className="card space-y-5 p-5 text-sm" aria-label="Filters">
      <div className="flex items-center justify-between"><p className="font-bold text-white">Filters</p><button className="text-xs text-aero-600" onClick={() => setF(emptyFilters())}>Reset</button></div>
      {stopsPresent.size > 1 && (
        <fieldset><legend className="label">Stops</legend><div className="flex flex-wrap gap-1.5">
          {(['0', '1', '2'] as const).filter((s) => stopsPresent.has(s)).map((s) => <Chip key={s} on={f.stops.has(s)} onClick={() => setF({ ...f, stops: toggle(f.stops, s) })}>{s === '0' ? 'Direct' : s === '1' ? '1 stop' : '2+ stops'}</Chip>)}
        </div></fieldset>
      )}
      {prices.length > 1 && hi > lo && !mixedCurrency && (
        <div><label className="label" htmlFor="maxp">Max price</label>
          <input id="maxp" type="range" min={lo} max={hi} step={Math.max(1, Math.round((hi - lo) / 50))} value={f.maxPrice ?? hi} onChange={(e) => setF({ ...f, maxPrice: Number(e.target.value) >= hi ? null : Number(e.target.value) })} className="w-full accent-[#1F6FEB]" />
          <p className="text-xs text-haze-400">Up to {money({ amount: f.maxPrice ?? hi, currency, status: null })}</p></div>
      )}
      {airlines.length > 1 && (
        <fieldset><legend className="label">Airlines</legend>
          {airlines.map((a) => <label key={a} className="flex items-center gap-2 py-1 text-haze-200"><input type="checkbox" className="accent-[#1F6FEB]" checked={f.airlines.has(a)} onChange={() => setF({ ...f, airlines: toggle(f.airlines, a) })} />{findAirline(a)?.name ?? a}</label>)}
        </fieldset>
      )}
      {(['dep', 'arr'] as const).map((k) => (
        <div key={k}><label className="label" htmlFor={`f-${k}`}>{k === 'dep' ? 'Departure time' : 'Arrival time'}</label>
          <select id={`f-${k}`} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value as TimeBucket })} className="field !py-2">{BUCKETS.map(([b, l]) => <option key={b} value={b}>{l}</option>)}</select></div>
      ))}
      {cabins.length > 1 && (
        <div><label className="label" htmlFor="f-cabin">Cabin</label>
          <select id="f-cabin" value={f.cabin ?? ''} onChange={(e) => setF({ ...f, cabin: e.target.value || null })} className="field !py-2"><option value="">All</option>{cabins.map((c) => <option key={c} value={c}>{c.replace('_', ' ')}</option>)}</select></div>
      )}
    </aside>
  );
}

export function FareResults(p: FareParams) {
  const [data, setData] = useState<FareSearchResponse | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [sort, setSort] = useState<SortKey>('recommended');
  const [f, setF] = useState<Filters>(emptyFilters);
  const [showFilters, setShowFilters] = useState(false);
  const key = JSON.stringify(p);

  useEffect(() => {
    let cancel = false;
    setLoading(true); setError(null); setF(emptyFilters());
    searchFares(p).then((d) => { if (!cancel) setData(d); }).catch((e) => { if (!cancel) { setData(null); setError(errOf(e)); } }).finally(() => { if (!cancel) setLoading(false); });
    return () => { cancel = true; };
  }, [key, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = useMemo(() => sortOffers(applyFilters(data?.offers ?? [], f), sort), [data, f, sort]);

  if (loading) return (
    <div className="space-y-3" role="status" aria-live="polite">
      <p className="text-sm font-medium text-haze-300">Searching fares from airlines and booking sites…</p>
      <div className="relative h-0.5 overflow-hidden rounded bg-white/5"><div className="absolute h-full w-1/3 animate-fly bg-gradient-to-r from-transparent via-aero-500 to-transparent" /></div>
      {[0, 1, 2].map((i) => <FlightSkeleton key={i} />)}
    </div>
  );
  if (error) {
    const title: Partial<Record<ApiError['code'], string>> = { unauthorized: 'Fare service authentication failed.', rate_limited: 'Fare search is temporarily limited. Please try again shortly.', upstream_unavailable: "We couldn't connect to the fare service.", timeout: "The fare service didn't respond in time.", bad_request: 'Please check your search.', not_configured: 'Fare search is not configured.' };
    return <Panel icon={error.code === 'not_configured' || error.code === 'unauthorized' ? 'lock' : 'error'} title={title[error.code] ?? error.error}
      action={!['not_configured', 'bad_request', 'unauthorized'].includes(error.code) ? <button className="btn-ghost" onClick={() => setAttempt((a) => a + 1)}>Try again</button> : undefined}>
      {error.code === 'bad_request' ? error.error : 'No prices are shown because FLYAWAY only displays real fare quotes.'}</Panel>;
  }
  if (!data?.offers.length) return <Panel icon="empty" title="No flights found">No fares were returned for this route and date. Try nearby dates, another airport in the same city, or a different cabin.</Panel>;

  const cheapest = sortOffers(data.offers, 'cheapest')[0], fastest = sortOffers(data.offers, 'fastest')[0];
  return (
    <div className="grid gap-5 lg:grid-cols-[260px_1fr]">
      <div className={`${showFilters ? '' : 'hidden'} lg:block`}><FilterPanel offers={data.offers} f={f} setF={setF} /></div>
      <div className="min-w-0">
        <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {([['recommended', 'Recommended', sortOffers(data.offers, 'recommended')[0]], ['cheapest', 'Cheapest', cheapest], ['fastest', 'Fastest', fastest]] as const).map(([k, l, o]) => (
            <button key={k} onClick={() => setSort(k)} aria-pressed={sort === k} className={`rounded-xl border px-4 py-3 text-left transition ${sort === k ? 'border-aero-500 bg-aero-500/[0.06]' : 'border-white/[0.1] bg-night-900 hover:border-aero-500/50'} ${k === 'fastest' ? 'hidden sm:block' : ''}`}>
              <span className="block text-xs font-semibold text-haze-400">{l}</span>
              <span className="block font-bold text-white">{money(o?.price ?? null) ?? '—'}{(() => { const m = o ? legMinutes(o.outbound) : null; return m != null ? <span className="ml-1.5 text-xs font-normal text-haze-400">{duration(m)}</span> : null; })()}</span>
            </button>
          ))}
        </div>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <button className="btn-ghost !py-1.5 text-xs lg:hidden" onClick={() => setShowFilters(!showFilters)} aria-expanded={showFilters}>Filters</button>
          <p className="text-sm text-haze-400">{list.length} of {data.offers.length} itineraries</p>
          <label className="ml-auto flex items-center gap-2 text-xs text-haze-400">Sort by
            <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="rounded-full border border-white/[0.12] bg-night-900 px-3 py-1.5 font-semibold text-white outline-none">
              {SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
        </div>
        {list.length === 0 ? <Panel icon="empty" title="No itineraries match these filters" action={<button className="btn-ghost" onClick={() => setF(emptyFilters())}>Clear filters</button>} />
          : <div className="space-y-3">{list.map((o, i) => <FareCard key={o.id} o={o} index={i} fetchedAt={data.fetchedAt} params={p} />)}</div>}
        <p className="mt-5 text-center text-[11px] text-haze-500">
          Fares from Ignav, quoted at {new Date(data.fetchedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} in the currency returned by the provider. Prices change often and are confirmed on the booking site. "Recommended" weighs price (60%), duration (30%) and stops (10%).
        </p>
      </div>
    </div>
  );
}
