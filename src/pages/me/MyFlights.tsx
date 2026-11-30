import { useState } from 'react';
import { Link } from 'react-router-dom';
import { legMinutes } from '../../../shared/fares.ts';
import { localToUtcMs } from '../../../shared/time.ts';
import { checkSavedFare } from '../../lib/monitor';
import { addReminder, deleteReminder, removeFare, useReminders, useSavedFares, type SavedFare } from '../../lib/userData';
import { loadSaved, removeSaved } from '../../lib/storage';
import { findAirline } from '../../data/airlines';
import { findAirport } from '../../data/airports';
import { duration, longDate } from '../../lib/format';
import { hm, money, stashOffer, ymd } from '../../components/fares/fareUtils';
import { PriceStatusBadge } from '../../components/fares/BookingOptions';
import { Empty, fmtDate, Section } from '../../components/me/MeLayout';

function searchHref(f: SavedFare) {
  const c = f.search;
  const q = new URLSearchParams({ from: c.origin, to: c.destination, date: c.departureDate, trip: c.returnDate ? 'return' : 'oneway', pax: String(c.adults), cabin: c.cabinClass });
  if (c.returnDate) q.set('ret', c.returnDate);
  if (c.children) q.set('children', String(c.children));
  return `/flights/results?${q}`;
}

function FareRow({ f }: { f: SavedFare }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const o = f.offer, first = o.outbound.segments[0], last = o.outbound.segments[o.outbound.segments.length - 1];
  const mins = legMinutes(o.outbound);
  const tz = findAirport(first.from ?? undefined)?.tz;
  const remind = (h: 24 | 12 | 3) => {
    if (!first.departureLocal || !tz) return setMsg('Reminders need a departure time and a known airport time zone.');
    const dep = localToUtcMs(first.departureLocal, tz);
    if (dep == null) return setMsg('Could not compute the departure time for this airport.');
    const due = dep - h * 3_600_000;
    if (due < Date.now()) return setMsg(`It's already less than ${h} hours before departure.`);
    const r = addReminder({ hoursBefore: h, label: `${first.carrier ?? ''}${first.flightNumber ?? ''}`, carrier: first.carrier, flightNumber: first.flightNumber, from: first.from ?? '', to: last.to ?? '', departureLocal: first.departureLocal, timeZone: tz, dueAt: new Date(due).toISOString() });
    setMsg(r === 'duplicate' ? 'That reminder already exists.' : r === 'saved' ? `Reminder set for ${h} hours before departure (${tz}).` : 'Saved for this session only.');
  };
  return (
    <li className="py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-white">{o.carriers.map((c) => findAirline(c)?.name ?? c).join(' + ') || 'Airline not available'} <span className="font-mono text-xs text-haze-400">{o.outbound.segments.map((s) => `${s.carrier ?? ''}${s.flightNumber ?? ''}`).join(' · ')}</span></p>
          <p className="text-sm text-haze-200">{first.from} {hm(first.departureLocal)} → {last.to} {hm(last.arrivalLocal)} · {mins != null ? duration(mins) : 'duration n/a'} · {o.outbound.stops === 0 ? 'Direct' : `${o.outbound.stops} stop${o.outbound.stops > 1 ? 's' : ''}`}</p>
          <p className="text-xs text-haze-500">{ymd(first.departureLocal) ? longDate(ymd(first.departureLocal)!) : f.search.departureDate}{o.inbound ? ' · round trip' : ''} · Provider: {f.bookingProvider ?? 'not recorded'} · Saved {fmtDate(f.savedAt)}</p>
        </div>
        <div className="text-right">
          <p className="text-[11px] text-haze-500">Saved price ({fmtDate(f.quotedAt)})</p>
          <p className="font-bold text-white">{money(o.price) ?? 'not available'}</p>
          {f.lastCheck && (
            <p className="mt-1 text-xs">
              {f.lastCheck.status === 'available' && <>Now: <span className="font-semibold text-white">{money(f.lastCheck.price) ?? 'no price'}</span> <PriceStatusBadge status={f.lastCheck.price?.status} /></>}
              {f.lastCheck.status === 'not_found' && <span className="text-amber-700">Not in current results</span>}
              {f.lastCheck.status === 'error' && <span className="text-rose-600">{f.lastCheck.message}</span>}
              <span className="block text-[10px] text-haze-500">checked {fmtDate(f.lastCheck.at)}</span>
            </p>
          )}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        <Link to={`/fare/${encodeURIComponent(o.id)}`} onClick={() => stashOffer(o, f.quotedAt)} className="btn-ghost !px-3 !py-1.5">View details</Link>
        <button disabled={busy} onClick={async () => { setBusy(true); setMsg(null); await checkSavedFare(f); setBusy(false); }} className="btn-ghost !px-3 !py-1.5">{busy ? 'Checking…' : 'Check updated availability'}</button>
        <Link to={searchHref(f)} className="btn-ghost !px-3 !py-1.5">Search similar flights</Link>
        <span className="flex items-center gap-1 text-haze-400">Remind me:{([24, 12, 3] as const).map((h) => <button key={h} onClick={() => remind(h)} className="rounded-full border border-white/[0.12] px-2 py-1 hover:border-aero-500">{h}h</button>)}</span>
        <button onClick={() => removeFare(f.id)} className="ml-auto text-rose-600 hover:underline">Remove</button>
      </div>
      {msg && <p className="mt-2 text-xs text-haze-400">{msg}</p>}
    </li>
  );
}

export default function MyFlights() {
  const fares = useSavedFares(), reminders = useReminders();
  const [schedules, setSchedules] = useState(loadSaved);
  return (
    <div className="space-y-5">
      <Section title="Saved flights" count={fares.length}>
        {fares.length === 0 ? <Empty>Save a fare from search results with the ☆ Save button. <Link to="/flights" className="text-aero-600">Search flights →</Link></Empty> : <ul className="divide-y divide-white/[0.08]">{fares.map((f) => <FareRow key={f.id} f={f} />)}</ul>}
        {fares.length > 0 && <p className="mt-3 text-[11px] text-haze-500">A saved fare is a past quote, not a reservation. Use “Check updated availability” for a fresh Ignav search; the original price is kept separately.</p>}
      </Section>
      <Section title="Flight reminders" count={reminders.length}>
        {reminders.length === 0 ? <Empty>No reminders. Add one from a saved flight (24h, 12h or 3h before departure).</Empty> : (
          <ul className="divide-y divide-white/[0.08]">{reminders.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
              <span><span className="font-semibold text-white">{r.label}</span> · {r.from} → {r.to} · departs {r.departureLocal.replace('T', ' ')} ({r.timeZone})</span>
              <span className="flex items-center gap-3 text-xs"><span className="text-haze-400">{r.hoursBefore}h before · {fmtDate(r.dueAt)}</span>
                <span className={`rounded-full px-2 py-0.5 font-semibold ${r.status === 'scheduled' ? 'bg-aero-500/10 text-aero-600' : r.status === 'delivered' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>{r.status}</span>
                <button onClick={() => deleteReminder(r.id)} className="text-rose-600">Delete</button></span>
            </li>))}</ul>
        )}
        <p className="mt-3 text-[11px] text-haze-500">Reminders are delivered only while FLYAWAY is open in this browser. A reminder that comes due while it's closed is marked “missed”.</p>
      </Section>
      {schedules.length > 0 && (
        <Section title="Saved schedules (OAG)" count={schedules.length}>
          <ul className="divide-y divide-white/[0.08]">{schedules.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
              <span><span className="font-mono font-semibold text-white">{s.carrier}{s.flightNumber}</span> · {s.from} → {s.to} · {longDate(s.departureDate)}</span>
              <span className="flex gap-3 text-xs">{s.key && <Link className="font-semibold text-aero-600" to={`/flight/${s.departureDate}/${encodeURIComponent(s.key)}`}>Flight status</Link>}<button className="text-rose-600" onClick={() => { removeSaved(s.id); setSchedules(loadSaved()); }}>Remove</button></span>
            </li>))}</ul>
        </Section>
      )}
    </div>
  );
}
