import { useMemo, useState } from 'react';
import { AIRLINES } from '../data/airlines';
import { AirlineBadge } from '../components/FlightCard';
import { PageHeader } from '../components/States';

const ALLIANCES = ['All', 'Star Alliance', 'oneworld', 'SkyTeam', 'Unaffiliated'] as const;

export default function Airlines() {
  const [q, setQ] = useState('');
  const [al, setAl] = useState<(typeof ALLIANCES)[number]>('All');
  const list = useMemo(() => AIRLINES.filter((a) =>
    (al === 'All' || (al === 'Unaffiliated' ? !a.alliance : a.alliance === al)) &&
    (!q || [a.iata, a.icao, a.name, a.country].some((x) => x.toLowerCase().includes(q.toLowerCase())))
  ).sort((a, b) => a.name.localeCompare(b.name)), [q, al]);
  return (
    <>
      <PageHeader eyebrow="Airlines" title="Airline directory">IATA and ICAO codes, home countries and alliance membership.</PageHeader>
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <input className="field max-w-md" placeholder="Search airlines" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="flex flex-wrap gap-1.5">
            {ALLIANCES.map((x) => <button key={x} onClick={() => setAl(x)} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${al === x ? 'bg-white text-night-950' : 'border border-white/10 text-haze-300 hover:text-white'}`}>{x}</button>)}
          </div>
        </div>
        <div className="card mt-6 divide-y divide-white/[0.05] overflow-hidden">
          {list.map((a) => (
            <div key={a.iata} className="flex items-center gap-4 px-5 py-3.5">
              <AirlineBadge iata={a.iata} />
              <div className="min-w-0 flex-1"><p className="truncate font-semibold text-white">{a.name}</p><p className="text-xs text-haze-400">{a.country}</p></div>
              <span className="hidden font-mono text-xs text-haze-400 sm:block">{a.icao}</span>
              <span className="w-28 text-right text-xs text-haze-300">{a.alliance ?? '—'}</span>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
