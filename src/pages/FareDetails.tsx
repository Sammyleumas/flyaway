import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { ApiError } from '../../shared/flight.ts';
import type { BookingLinksResponse, FareOffer } from '../../shared/fares.ts';
import { legMinutes } from '../../shared/fares.ts';
import { AirlineBadge } from '../components/FlightCard';
import { Panel } from '../components/States';
import { BookingOptions, PriceStatusBadge } from '../components/fares/BookingOptions';
import { FareJourney } from '../components/fares/FareJourney';
import { alertHref, money, readOffer } from '../components/fares/fareUtils';
import { isFareSaved, saveFare } from '../lib/userData';
import { findAirline } from '../data/airlines';
import { FlyawayApiError } from '../lib/api';
import { getBookingLinks } from '../lib/faresApi';
import { duration } from '../lib/format';

const ID_RE = /^[A-Za-z0-9_-]{8,128}$/;

export default function FareDetails() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const snap = ID_RE.test(id) ? readOffer(id) : null;
  const [check, setCheck] = useState<{ data?: BookingLinksResponse; error?: ApiError; loading: boolean }>({ loading: true });
  const [attempt, setAttempt] = useState(0);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!ID_RE.test(id)) return;
    setCheck({ loading: true });
    getBookingLinks(id).then((data) => setCheck({ data, loading: false }))
      .catch((e) => setCheck({ loading: false, error: e instanceof FlyawayApiError ? e.info : { error: "We couldn't connect to the fare service.", code: 'upstream_unavailable' } }));
  }, [id, attempt]);

  if (!ID_RE.test(id)) return <div className="px-4 py-16"><Panel icon="error" title="Invalid fare link" action={<Link to="/flights" className="btn-primary">New search</Link>} /></div>;

  // Prefer the provider's re-confirmed itinerary; fall back to the search snapshot (labelled).
  const o: FareOffer | null = check.data?.itinerary ?? snap?.o ?? null;
  const expired = check.error?.code === 'not_found';

  if (!o) {
    if (check.loading) return <div className="mx-auto max-w-5xl space-y-4 px-4 py-10 sm:px-6" role="status"><p className="text-sm text-haze-400">Checking this fare with the provider…</p><div className="skeleton h-28" /><div className="skeleton h-72" /></div>;
    return <div className="px-4 py-16"><Panel icon={expired ? 'empty' : 'error'} title={expired ? 'This fare has expired' : 'Fare details unavailable'}
      action={<div className="flex justify-center gap-2">{!expired && <button className="btn-ghost" onClick={() => setAttempt((a) => a + 1)}>Try again</button>}<Link to="/flights" className="btn-primary">Search again</Link></div>}>
      {expired ? 'Flight prices change frequently and this offer is no longer available. Please search again for current fares.' : check.error?.error}</Panel></div>;
  }

  const name = o.carriers.map((c) => findAirline(c)?.name ?? c).join(' + ') || 'Airline not available';
  const total = (legMinutes(o.outbound) ?? 0) + (o.inbound ? legMinutes(o.inbound) ?? 0 : 0);
  const fromConfirmed = !!check.data?.itinerary;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <button onClick={() => nav(-1)} className="text-sm text-haze-400 hover:text-aero-600">← Back to results</button>

      {expired && <p role="alert" className="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">This fare has expired or is no longer offered by the provider. The details below are from your earlier search and can't be booked. <Link to="/flights" className="font-semibold underline">Search again</Link></p>}

      <header className="card mt-4 flex flex-wrap items-center gap-4 p-5 sm:p-6">
        <AirlineBadge iata={o.carriers[0]} size="lg" />
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-extrabold text-white">{o.outbound.segments[0].from} → {o.outbound.segments[o.outbound.segments.length - 1].to}{o.inbound ? ' · Round trip' : ''}</h1>
          <p className="text-sm text-haze-300">{name}{o.cabinClass ? ` · ${o.cabinClass.replace('_', ' ')}` : ''}{total ? ` · ${duration(total)} total flying + layovers` : ''}</p>
        </div>
        <div className="text-right">
          <p className="text-3xl font-extrabold text-white">{money(o.price) ?? <span className="text-base text-haze-400">Price not available</span>}</p>
          <p className="text-[11px] text-haze-500">total · {o.price?.currency ?? 'currency not supplied'}</p>
          <PriceStatusBadge status={o.price?.status} />
        </div>
        {snap?.criteria && !expired && (
          <div className="flex w-full flex-wrap gap-2 border-t border-white/[0.08] pt-4 text-xs">
            <button className="btn-ghost !px-3 !py-1.5" disabled={isFareSaved(o) || !!savedMsg} onClick={() => { const r = saveFare(o, { ...snap.criteria!, currency: o.price?.currency ?? snap.criteria!.currency }, check.data?.fetchedAt ?? snap.fetchedAt, check.data?.links[0]?.provider ?? null); setSavedMsg(r === 'duplicate' ? 'Already saved' : r === 'saved' ? 'Saved to My Flights' : 'Saved for this session only'); }}>{savedMsg ?? (isFareSaved(o) ? '★ Saved' : '☆ Save flight')}</button>
            <Link to={alertHref({ ...snap.criteria, currency: o.price?.currency ?? snap.criteria.currency }, o.price, o.id)} className="btn-ghost !px-3 !py-1.5">🔔 Create price alert</Link>
          </div>
        )}
      </header>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <FareJourney leg={o.outbound} title="Outbound" />
          {o.inbound && <FareJourney leg={o.inbound} title="Return" />}
        </div>
        <aside className="space-y-4">
          <section className="card p-5">
            <p className="eyebrow">Fare details</p>
            <dl className="mt-3 divide-y divide-white/[0.06] text-sm">
              {[
                ['Total fare', money(o.price)],
                ['Currency', o.price?.currency],
                ['Price status', o.price?.status === 'verified' ? 'Verified by provider' : o.price?.status === 'unverified' ? 'Unverified — may change' : null],
                ['Fare breakdown', null],
                ['Carry-on bags', o.bags?.carryOn != null ? String(o.bags.carryOn) : null],
                ['Checked bags', o.bags?.checked != null ? String(o.bags.checked) : null],
                ['Fare rules', null],
                ['Self-transfer', o.requiresSelfTransfer == null ? null : o.requiresSelfTransfer ? 'Yes — re-check bags between flights' : 'No'],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3 py-2"><dt className="text-haze-400">{k}</dt><dd className={`text-right ${v ? 'font-medium text-white' : 'text-haze-500'}`}>{v ?? 'Not provided'}</dd></div>
              ))}
            </dl>
            <p className="mt-3 text-[11px] text-haze-500">
              {fromConfirmed ? `Re-confirmed with the provider at ${new Date(check.data!.fetchedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.` : snap ? `From your search at ${new Date(snap.fetchedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.` : ''} Fare validity isn't supplied by the provider; prices may change before checkout. Fare rules are shown on the booking site.
            </p>
          </section>
          {!expired && (
            <section className="card p-5">
              <p className="eyebrow">Book this flight</p>
              <div className="mt-3">
                {check.loading && <p className="text-sm text-haze-400">Checking booking options…</p>}
                {check.error && !expired && <div className="text-sm text-rose-600">{check.error.error} <button className="ml-1 underline" onClick={() => setAttempt((a) => a + 1)}>Retry</button></div>}
                {check.data && <BookingOptions data={check.data} />}
              </div>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
