import { Link, useSearchParams } from 'react-router-dom';
import { useState } from 'react';
import { SearchForm } from '../components/SearchForm';
import { PageHeader } from '../components/States';
import { clearRecent, loadRecent } from '../lib/history';
import { findAirport } from '../data/airports';
import { longDate } from '../lib/format';

export default function FlightSearch() {
  const [params] = useSearchParams();
  const [recent, setRecent] = useState(loadRecent);
  return (
    <>
      <PageHeader eyebrow="Flight search" title="Where are you flying?">Search scheduled flights between any two airports. Results come directly from OAG.</PageHeader>
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <SearchForm compact initial={{ from: params.get('from') ?? '', to: params.get('to') ?? '' }} />
        <div className="mt-12">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-[0.16em] text-haze-400">Recent searches</h2>
            {recent.length > 0 && <button onClick={() => { clearRecent(); setRecent([]); }} className="text-xs text-haze-500 hover:text-white">Clear</button>}
          </div>
          {recent.length === 0 ? <p className="mt-4 text-sm text-haze-500">Your recent searches on this device will appear here.</p> : (
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {recent.map((r) => {
                const q = new URLSearchParams({ from: r.from, to: r.to, date: r.date, trip: r.trip, pax: String(r.pax), cabin: r.cabin, ...(r.ret ? { ret: r.ret } : {}) });
                return (
                  <Link key={r.at} to={`/flights/results?${q}`} className="card p-4 transition hover:border-aero-500/40">
                    <p className="font-mono text-lg text-white">{r.from} <span className="text-aero-400">→</span> {r.to}</p>
                    <p className="text-xs text-haze-400">{findAirport(r.from)?.city ?? r.from} to {findAirport(r.to)?.city ?? r.to}</p>
                    <p className="mt-2 text-xs text-haze-500">{longDate(r.date)} · {r.pax} pax</p>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
