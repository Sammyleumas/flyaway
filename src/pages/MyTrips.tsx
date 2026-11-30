import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader } from '../components/States';
import { AirportInput } from '../components/AirportInput';
import { longDate, localTime } from '../lib/format';
import { addAlert, loadAlerts, loadSaved, pruneSaved, removeAlert, removeSaved, type LocalAlert, type SavedFlight } from '../lib/storage';
import { clearRecent, loadRecent, type RecentSearch } from '../lib/history';
import { findAirport } from '../data/airports';

function Section({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return (
    <section className="card p-6">
      <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-[0.16em] text-haze-300">
        {title}{count != null && <span className="rounded-full bg-white/5 px-2 py-0.5 text-[10px] text-haze-400">{count}</span>}
      </h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** Features that cannot work honestly without services FLYAWAY deliberately does not run yet. */
const NEEDS_SERVICES = [
  ['Accounts & sign-in', 'Requires an identity provider (e.g. Auth0, Clerk).'],
  ['Sync across devices', 'Requires persistent server storage.'],
  ['Delay / gate-change notifications', 'Requires scheduled background checks plus push or email delivery.'],
  ['Price alerts', 'Requires a fares provider and scheduled background checks.'],
  ['Admin usage analytics', 'Requires persistent log storage (API calls are logged to Vercel runtime logs today).'],
  ['Live aircraft positions', 'Requires an ADS-B / positional data provider.'],
];

export default function MyTrips() {
  const [saved, setSaved] = useState<SavedFlight[]>([]);
  const [alerts, setAlerts] = useState<LocalAlert[]>([]);
  const [recent, setRecent] = useState<RecentSearch[]>([]);
  const [na, setNa] = useState({ from: '', to: '', date: '', price: '' });
  const [err, setErr] = useState<string | null>(null);

  const refresh = () => { setSaved(loadSaved().sort((a, b) => a.departureDate.localeCompare(b.departureDate))); setAlerts(loadAlerts()); setRecent(loadRecent()); };
  useEffect(() => { pruneSaved(); refresh(); }, []);

  const submitAlert = (e: FormEvent) => {
    e.preventDefault();
    if (!/^[A-Z]{3}$/.test(na.from) || !/^[A-Z]{3}$/.test(na.to) || na.from === na.to) return setErr('Choose two different airports');
    addAlert({ from: na.from, to: na.to, date: na.date || undefined, targetPrice: na.price ? Number(na.price) : undefined });
    setNa({ from: '', to: '', date: '', price: '' }); setErr(null); refresh();
  };

  return (
    <>
      <PageHeader eyebrow="My trips" title="Your flights, on this device">Saved flights, watched routes and recent searches are kept in this browser only. No account, no server storage.</PageHeader>
      <div className="mx-auto grid max-w-7xl gap-4 px-4 py-10 sm:px-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Section title="Saved flights" count={saved.length}>
            {saved.length === 0 ? <p className="text-sm text-haze-500">Open any flight and select “Save flight”. <Link to="/flights" className="text-aero-300">Search flights →</Link></p> : (
              <ul className="divide-y divide-white/[0.05]">
                {saved.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
                    <span className="w-16 font-mono text-sm text-cyan-300">{s.carrier}{s.flightNumber}</span>
                    <span className="min-w-0 flex-1 text-sm text-white">{s.from} → {s.to}
                      <span className="block text-xs text-haze-500">{longDate(s.departureDate)}{s.scheduledDeparture ? ` · scheduled ${localTime(s.scheduledDeparture)}` : ''}</span></span>
                    {s.key && <Link className="text-xs font-semibold text-aero-300" to={`/flight/${s.departureDate}/${encodeURIComponent(s.key)}`}>Live status</Link>}
                    <button onClick={() => { removeSaved(s.id); refresh(); }} className="text-xs text-haze-500 hover:text-rose-300">Remove</button>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-[11px] text-haze-500">Flights more than 7 days in the past are removed automatically. Status is always re-fetched from OAG, never read from storage.</p>
          </Section>
          <Section title="Recent searches" count={recent.length}>
            {recent.length === 0 ? <p className="text-sm text-haze-500">Searches you run appear here.</p> : (
              <>
                <ul className="divide-y divide-white/[0.05]">
                  {recent.map((r) => (
                    <li key={r.at} className="flex items-center justify-between py-2.5 text-sm">
                      <Link to={`/flights/results?${new URLSearchParams({ from: r.from, to: r.to, date: r.date, trip: r.trip, pax: String(r.pax), cabin: r.cabin, ...(r.ret ? { ret: r.ret } : {}) })}`} className="font-mono text-white hover:text-aero-300">{r.from} → {r.to}</Link>
                      <span className="text-xs text-haze-500">{longDate(r.date)}</span>
                    </li>
                  ))}
                </ul>
                <button onClick={() => { clearRecent(); refresh(); }} className="mt-3 text-xs text-haze-500 hover:text-white">Clear history</button>
              </>
            )}
          </Section>
        </div>
        <div className="space-y-4">
          <Section title="Watched routes" count={alerts.length}>
            <p className="mb-3 text-xs text-haze-500">Stored locally as a watch-list. Automatic price alerts need a fares provider and background checks (see below).</p>
            <form onSubmit={submitAlert} className="space-y-3">
              <AirportInput label="From" value={na.from} onChange={(x) => setNa({ ...na, from: x })} />
              <AirportInput label="To" value={na.to} onChange={(x) => setNa({ ...na, to: x })} icon="arr" />
              <div className="grid grid-cols-2 gap-2">
                <input type="date" className="field [color-scheme:dark]" value={na.date} onChange={(e) => setNa({ ...na, date: e.target.value })} aria-label="Date (optional)" />
                <input type="number" min="1" className="field" placeholder="Target USD" value={na.price} onChange={(e) => setNa({ ...na, price: e.target.value })} aria-label="Target price (optional)" />
              </div>
              {err && <p className="text-sm text-rose-300">{err}</p>}
              <button className="btn-primary w-full">Watch route</button>
            </form>
            <ul className="mt-4 space-y-2">
              {alerts.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-2 rounded-lg bg-night-800/60 px-3 py-2 text-sm">
                  <Link to={`/flights/results?from=${a.from}&to=${a.to}&date=${a.date ?? ''}`} className="font-mono text-white hover:text-aero-300">{a.from} → {a.to}
                    <span className="ml-2 font-sans text-xs text-haze-400">{findAirport(a.to)?.city}{a.targetPrice ? ` · ≤ $${a.targetPrice}` : ''}</span></Link>
                  <button onClick={() => { removeAlert(a.id); refresh(); }} className="text-xs text-haze-500 hover:text-rose-300">Delete</button>
                </li>
              ))}
            </ul>
          </Section>
          <Section title="Requires additional services">
            <ul className="space-y-3">
              {NEEDS_SERVICES.map(([t, d]) => (
                <li key={t} className="flex gap-3"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-300" /><span><span className="block text-sm font-semibold text-white">{t}</span><span className="text-xs text-haze-400">{d}</span></span></li>
              ))}
            </ul>
          </Section>
        </div>
      </div>
    </>
  );
}
