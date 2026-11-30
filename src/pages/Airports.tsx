import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AIRPORTS, findAirport } from '../data/airports';
import { PageHeader, Panel } from '../components/States';
import { SearchForm } from '../components/SearchForm';

function LocalClock({ tz }: { tz: string }) {
  const now = new Date();
  return <>{now.toLocaleTimeString('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit' })}</>;
}

export function AirportList() {
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const s = q.toLowerCase();
    return AIRPORTS.filter((a) => !s || [a.iata, a.city, a.name, a.country].some((x) => x.toLowerCase().includes(s)));
  }, [q]);
  return (
    <>
      <PageHeader eyebrow="Airports" title="Airport directory">Codes, locations and local time for major international airports.</PageHeader>
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <input className="field max-w-md" placeholder="Search by code, city or country" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((a) => (
            <Link key={a.iata} to={`/airports/${a.iata}`} className="card flex items-center gap-4 p-4 transition hover:border-aero-500/40">
              <span className="font-mono text-2xl text-cyan-300">{a.iata}</span>
              <span className="min-w-0"><span className="block truncate font-semibold text-white">{a.city}</span><span className="block truncate text-xs text-haze-400">{a.name}</span></span>
            </Link>
          ))}
        </div>
        {list.length === 0 && <p className="mt-6 text-sm text-haze-500">No airports match “{q}”.</p>}
      </div>
    </>
  );
}

export function AirportDetail() {
  const { iata = '' } = useParams();
  const a = findAirport(iata);
  if (!a) return <div className="px-4 py-16"><Panel icon="empty" title="Airport not in directory">{iata.toUpperCase()} is not yet in the FLYAWAY airport directory.</Panel></div>;
  return (
    <>
      <PageHeader eyebrow={`${a.iata} · ${a.icao}`} title={a.name}>{a.city}, {a.country}</PageHeader>
      <div className="mx-auto grid max-w-7xl gap-4 px-4 py-10 sm:px-6 md:grid-cols-4">
        {[['Local time', <LocalClock tz={a.tz} />], ['Time zone', a.tz], ['Coordinates', `${a.lat.toFixed(3)}, ${a.lon.toFixed(3)}`], ['ICAO', a.icao]].map(([k, v], i) => (
          <div key={i} className="card p-5"><p className="label">{k}</p><p className="font-mono text-lg text-white">{v}</p></div>
        ))}
        <div className="md:col-span-4">
          <h2 className="mb-3 mt-6 text-lg font-bold text-white">Search departures from {a.city}</h2>
          <SearchForm compact initial={{ from: a.iata }} />
        </div>
      </div>
    </>
  );
}
