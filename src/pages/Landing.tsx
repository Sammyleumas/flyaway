import { Link } from 'react-router-dom';
import { SearchForm } from '../components/SearchForm';
import { AIRPORTS, findAirport } from '../data/airports';

// Equirectangular projection for the decorative network map (real airport coordinates).
const W = 1000, H = 500;
const proj = (lat: number, lon: number) => [((lon + 180) / 360) * W, ((90 - lat) / 180) * H] as const;
function arc(a: string, b: string) {
  const A = findAirport(a)!, B = findAirport(b)!;
  const [x1, y1] = proj(A.lat, A.lon), [x2, y2] = proj(B.lat, B.lon);
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2 - Math.hypot(x2 - x1, y2 - y1) * 0.28;
  return `M${x1},${y1} Q${mx},${my} ${x2},${y2}`;
}
const ROUTES: [string, string][] = [['LOS', 'LHR'], ['LHR', 'JFK'], ['DXB', 'SIN'], ['LOS', 'DXB'], ['JFK', 'GRU'], ['NBO', 'AMS'], ['SIN', 'SYD'], ['LAX', 'NRT'], ['JNB', 'DOH'], ['CDG', 'ACC']];

function NetworkMap() {
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full" aria-hidden>
      <defs>
        <linearGradient id="arcg" x1="0" x2="1"><stop offset="0" stopColor="#2F7BFF" stopOpacity="0" /><stop offset=".5" stopColor="#3DD6E6" /><stop offset="1" stopColor="#2F7BFF" stopOpacity="0" /></linearGradient>
      </defs>
      {AIRPORTS.map((a) => { const [x, y] = proj(a.lat, a.lon); return <circle key={a.iata} cx={x} cy={y} r={2} fill="#8DB8FF" opacity=".55" />; })}
      {ROUTES.map(([a, b], i) => (
        <path key={i} d={arc(a, b)} fill="none" stroke="url(#arcg)" strokeWidth={a === 'LOS' && b === 'LHR' ? 2 : 1.1} strokeDasharray="4 6" opacity={a === 'LOS' && b === 'LHR' ? 1 : 0.55}>
          <animate attributeName="stroke-dashoffset" from="100" to="0" dur={`${6 + i}s`} repeatCount="indefinite" />
        </path>
      ))}
    </svg>
  );
}

const SERVICES = [
  { title: 'Global schedules', body: 'Search scheduled flights between any two airports, worldwide, by date.', tag: 'OAG Flight Info', live: true },
  { title: 'Flight status', body: 'Estimated and actual gate times, terminals, gates and delay states as the airline reports them.', tag: 'OAG Status', live: true },
  { title: 'Fare comparison', body: 'Live fare quotes and booking links from Ignav. We never estimate or invent prices; you book directly with the provider.', tag: 'Ignav', live: true },
  { title: 'Live positions', body: 'Reported ADS-B positions from the tracking provider, labelled live only when recent. Schedules are never shown as tracks.', tag: 'OpenSky Network', live: true },
];

export default function Landing() {
  return (
    <>
      <section className="theme-dark hero-sky relative overflow-hidden text-haze-100">
        <div className="pointer-events-none absolute inset-x-0 top-6 mx-auto h-[380px] max-w-6xl opacity-60"><NetworkMap /></div>
        <img src="/flyaway-logo-512.png" alt="" aria-hidden className="pointer-events-none absolute right-10 top-16 hidden w-[240px] opacity-90 xl:block" />
        <div className="relative mx-auto max-w-7xl px-4 pb-14 pt-14 sm:px-6 sm:pt-20">
          <div className="max-w-2xl animate-rise">
            <h1 className="text-5xl font-extrabold tracking-tight text-white sm:text-6xl">Flyaway</h1>
            <p className="mt-2 text-3xl font-bold tracking-tight text-white sm:text-4xl">Your World, Your Flight, Your Way.</p>
            <p className="mt-4 max-w-md text-lg text-haze-200">Compare fares, follow schedules and track flights — all in one place.</p>
          </div>
          <div className="theme-light mt-10 max-w-5xl rounded-3xl"><SearchForm initial={{ from: 'LOS', to: 'LHR' }} /></div>
          <ul className="mt-10 grid max-w-4xl grid-cols-2 gap-6 text-center text-sm font-semibold text-white sm:grid-cols-4">
            {[
              ['Real flight data', 'M12 2 3 7v6c0 5 4 8 9 9 5-1 9-4 9-9V7z', '/flights'],
              ['Live tracking', 'M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12zm0-9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z', '/live'],
              ['Flight details', 'M6 3h9l3 3v15H6zM9 9h6M9 13h6M9 17h4', '/track'],
              ['Global coverage', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18', '/airports'],
            ].map(([label, d, to]) => (
              <li key={label}><Link to={to} className="group flex flex-col items-center gap-2">
                <svg viewBox="0 0 24 24" className="h-6 w-6 text-haze-100 transition group-hover:text-cyan-300" fill="none" stroke="currentColor" strokeWidth="1.7"><path d={d} /></svg>{label}
              </Link></li>
            ))}
          </ul>
        </div>
      </section>
      <section className="mx-auto max-w-7xl px-4 pt-10 sm:px-6">
        <div className="flex flex-wrap items-center gap-2 text-sm text-haze-400">
          <span className="font-semibold text-haze-200">Popular routes:</span>
          {[['LOS', 'LHR'], ['ABV', 'DXB'], ['ACC', 'JFK'], ['NBO', 'CDG']].map(([a, b]) => (
            <Link key={a + b} to={`/flights?from=${a}&to=${b}`} className="rounded-full border border-white/[0.12] bg-night-900 px-3 py-1 font-mono text-haze-200 shadow-sm hover:border-aero-500 hover:text-aero-600">{a} → {b}</Link>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <p className="eyebrow">Data services</p>
            <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-white">Separate sources. No blurred lines.</h2>
          </div>
          <p className="max-w-md text-sm text-haze-400">Schedules, status, fares and aircraft positions come from different systems. FLYAWAY labels every value with where it came from — and shows nothing when a source isn't connected.</p>
        </div>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {SERVICES.map((s) => (
            <div key={s.title} className="card p-6">
              <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${s.live ? 'bg-cyan-400/10 text-cyan-300' : 'bg-white/5 text-haze-400'}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${s.live ? 'bg-cyan-400' : 'bg-haze-500'}`} />{s.tag}{s.live ? '' : ' · later phase'}
              </span>
              <h3 className="mt-5 text-lg font-bold text-white">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-haze-400">{s.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 pb-24 sm:px-6">
        <div className="card grid gap-8 overflow-hidden p-8 md:grid-cols-3 md:p-12">
          {[
            ['Track a flight', 'Enter a flight number to follow departure and arrival times through the day.', '/track', 'Open tracker'],
            ['Explore airports', 'Codes, time zones and departures for major airports across six continents.', '/airports', 'Browse airports'],
            ['Save & get alerts', 'Save fares and routes, and set target-price alerts — no account needed.', '/me', 'My FLYAWAY'],
          ].map(([t, b, to, cta]) => (
            <div key={t}>
              <h3 className="text-lg font-bold text-white">{t}</h3>
              <p className="mt-2 text-sm text-haze-400">{b}</p>
              <Link to={to} className="mt-4 inline-flex text-sm font-semibold text-aero-300 hover:text-white">{cta} →</Link>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
