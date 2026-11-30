import { useState } from 'react';
import { Link } from 'react-router-dom';
import { removeSearch, saveSearch, searchToQuery, useSavedSearches } from '../../lib/userData';
import { clearRecent, loadRecent } from '../../lib/history';
import { findAirport } from '../../data/airports';
import { longDate } from '../../lib/format';
import { Empty, Section } from '../../components/me/MeLayout';
import { CABINS } from '../../components/SearchForm';

const cabinLabel = (c: string) => CABINS.find(([k]) => k === c)?.[1] ?? c;
const city = (iata: string) => findAirport(iata)?.city ?? iata;

export default function SavedSearches() {
  const saved = useSavedSearches();
  const [recent, setRecent] = useState(loadRecent);
  return (
    <div className="space-y-5">
      <Section title="Saved searches" count={saved.length}>
        {saved.length === 0 ? <Empty>Save a route from the results page with “Save search”.</Empty> : (
          <ul className="grid gap-3 sm:grid-cols-2">{saved.map((s) => {
            const pax = s.adults + s.children + s.infSeat + s.infLap;
            return (
              <li key={s.id} className="rounded-xl border border-white/[0.1] p-4">
                <p className="font-semibold text-white">{city(s.from)} ({s.from}) → {city(s.to)} ({s.to})</p>
                <p className="text-xs text-haze-400">{s.trip === 'return' ? 'Round trip' : 'One-way'} · {s.date ? longDate(s.date) : 'no date'}{s.ret ? ` – ${longDate(s.ret)}` : ''}</p>
                <p className="text-xs text-haze-400">{pax} passenger{pax > 1 ? 's' : ''} ({s.adults} adult{s.adults > 1 ? 's' : ''}{s.children ? `, ${s.children} child` : ''}{s.infSeat + s.infLap ? `, ${s.infSeat + s.infLap} infant` : ''}) · {cabinLabel(s.cabin)}</p>
                <div className="mt-3 flex items-center gap-2">
                  <Link to={`/flights/results?${searchToQuery(s)}`} className="btn-primary !px-3 !py-1.5 text-xs">SEARCH AGAIN</Link>
                  <button onClick={() => removeSearch(s.id)} className="ml-auto text-xs text-rose-600">Remove</button>
                </div>
              </li>);
          })}</ul>
        )}
      </Section>
      <Section title="Recent searches" count={recent.length} action={recent.length > 0 ? <button className="text-xs text-haze-400 hover:text-rose-600" onClick={() => { clearRecent(); setRecent([]); }}>Clear history</button> : undefined}>
        {recent.length === 0 ? <Empty>Searches you run appear here.</Empty> : (
          <ul className="divide-y divide-white/[0.08]">{recent.map((r) => {
            const q = new URLSearchParams({ from: r.from, to: r.to, date: r.date, trip: r.trip, pax: String(r.pax), cabin: r.cabin, ...(r.ret ? { ret: r.ret } : {}) });
            return (
              <li key={r.at} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <Link to={`/flights/results?${q}`} className="font-mono text-white hover:text-aero-600">{r.from} → {r.to}</Link>
                <span className="flex items-center gap-3 text-xs text-haze-400">{longDate(r.date)} · {cabinLabel(r.cabin)}
                  <button className="font-semibold text-aero-600" onClick={() => saveSearch({ trip: r.trip, from: r.from, to: r.to, date: r.date, ret: r.ret, adults: r.pax, children: 0, infSeat: 0, infLap: 0, cabin: r.cabin })}>Save</button></span>
              </li>);
          })}</ul>
        )}
      </Section>
    </div>
  );
}
