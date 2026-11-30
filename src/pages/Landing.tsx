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
  { title: 'Fare comparison', body: 'Price comparison arrives with a dedicated fares provider. We never estimate or invent prices.', tag: 'Fares provider', live: false },
  { title: 'Live positions', body: 'Real aircraft positions require an ADS-B feed. Schedules are never shown as live tracks.', tag: 'ADS-B provider', live: false },
];

export default function Landing() {
  return (
    <>
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_60%_at_50%_-10%,rgba(47,123,255,.28),transparent_60%)]" />
        <div className="grid-bg absolute inset-0 [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]" />
        <div className="pointer-events-none absolute inset-x-0 top-16 mx-auto h-[420px] max-w-6xl opacity-70 sm:top-10"><NetworkMap /></div>
        <div className="relative mx-auto max-w-7xl px-4 pb-20 pt-16 sm:px-6 sm:pt-24">
          <div className="max-w-3xl animate-rise">
            <p className="eyebrow">Global flight intelligence</p>
            <h1 className="mt-4 text-4xl font-extrabold leading-[1.05] tracking-tight text-white sm:text-6xl">
              Every flight.<br /><span className="bg-gradient-to-r from-aero-400 via-cyan-300 to-white bg-clip-text text-transparent">One clear view.</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg text-haze-300">
              FLYAWAY brings schedules, flight status and airport intelligence for the world's airlines into a single, precise workspace.
            </p>
          </div>
          <div className="mt-12"><SearchForm initial={{ from: 'LOS', to: 'LHR' }} /></div>
          <div className="mt-6 flex flex-wrap gap-2 text-xs text-haze-400">
            <span>Popular:</span>
            {[['LOS', 'LHR'], ['ABV', 'DXB'], ['ACC', 'JFK'], ['NBO', 'CDG']].map(([a, b]) => (
              <Link key={a + b} to={`/flights?from=${a}&to=${b}`} className="rounded-full border border-white/10 px-3 py-1 font-mono text-haze-200 hover:border-aero-500 hover:text-white">{a} → {b}</Link>
            ))}
          </div>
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
                <span className={`h-1.5 w-1.5 rounded-full ${s.live ? 'bg-cyan-400' : 'bg-haze-500'}`} />{s.tag}{s.live ? '' : ' · Phase 3'}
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
            ['Save & get alerts', 'Save flights to your dashboard and set alerts for delays, gate changes and fares.', '/register', 'Create account'],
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
