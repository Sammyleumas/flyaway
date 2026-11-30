import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { supabase } from '../lib/supabase';
import { PageHeader } from '../components/States';
import { AirportInput } from '../components/AirportInput';
import { longDate, localTime } from '../lib/format';

interface Saved { id: string; departure_date: string; schedule_instance_key: string | null; carrier_iata: string; flight_number: string; origin_iata: string; destination_iata: string; scheduled_departure_local: string | null; snapshot_captured_at: string }
interface Search { id: string; origin_iata: string | null; destination_iata: string | null; departure_date: string; carrier_iata: string | null; flight_number: string | null; result_count: number | null; created_at: string }
interface Alert { id: string; origin_iata: string; destination_iata: string; departure_date: string | null; target_price: number | null; currency: string; active: boolean }
interface Note { id: string; kind: string; title: string; body: string | null; read_at: string | null; created_at: string }

function Section({ title, children, count }: { title: string; children: React.ReactNode; count?: number }) {
  return (
    <section className="card p-6">
      <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-[0.16em] text-haze-300">{title}{count != null && <span className="rounded-full bg-white/5 px-2 py-0.5 text-[10px] text-haze-400">{count}</span>}</h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

export default function Dashboard() {
  const { session, profile } = useAuth();
  const [saved, setSaved] = useState<Saved[]>([]);
  const [searches, setSearches] = useState<Search[]>([]);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [na, setNa] = useState({ from: '', to: '', date: '', price: '' });

  const load = async () => {
    if (!supabase) return;
    const [a, b, c, d] = await Promise.all([
      supabase.from('saved_flights').select('*').order('departure_date'),
      supabase.from('flight_searches').select('*').order('created_at', { ascending: false }).limit(10),
      supabase.from('price_alerts').select('*').order('created_at', { ascending: false }),
      supabase.from('flight_notifications').select('*').order('created_at', { ascending: false }).limit(20),
    ]);
    const e = a.error ?? b.error ?? c.error ?? d.error;
    if (e) setErr(e.message);
    setSaved((a.data as Saved[]) ?? []); setSearches((b.data as Search[]) ?? []); setAlerts((c.data as Alert[]) ?? []); setNotes((d.data as Note[]) ?? []);
  };
  useEffect(() => { load(); }, []);

  const removeSaved = async (id: string) => { await supabase?.from('saved_flights').delete().eq('id', id); load(); };
  const removeAlert = async (id: string) => { await supabase?.from('price_alerts').delete().eq('id', id); load(); };
  const addAlert = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase || !session) return;
    if (!/^[A-Z]{3}$/.test(na.from) || !/^[A-Z]{3}$/.test(na.to) || na.from === na.to) return setErr('Choose two different airports for the alert');
    const { error } = await supabase.from('price_alerts').insert({ user_id: session.user.id, origin_iata: na.from, destination_iata: na.to, departure_date: na.date || null, target_price: na.price ? Number(na.price) : null });
    if (error) return setErr(error.message);
    setNa({ from: '', to: '', date: '', price: '' }); setErr(null); load();
  };

  return (
    <>
      <PageHeader eyebrow="Dashboard" title={`Hello${profile?.display_name ? `, ${profile.display_name}` : ''}`}>Your saved flights, alerts and recent activity.</PageHeader>
      <div className="mx-auto grid max-w-7xl gap-4 px-4 py-10 sm:px-6 lg:grid-cols-3">
        {err && <p className="text-sm text-rose-300 lg:col-span-3">{err}</p>}
        <div className="space-y-4 lg:col-span-2">
          <Section title="Saved flights" count={saved.length}>
            {saved.length === 0 ? <p className="text-sm text-haze-500">Open any flight and select “Save flight”. <Link to="/flights" className="text-aero-300">Search flights →</Link></p> : (
              <ul className="divide-y divide-white/[0.05]">
                {saved.map((s) => (
                  <li key={s.id} className="flex items-center gap-4 py-3">
                    <span className="font-mono text-sm text-cyan-300">{s.carrier_iata}{s.flight_number}</span>
                    <span className="flex-1 text-sm text-white">{s.origin_iata} → {s.destination_iata}<span className="block text-xs text-haze-500">{longDate(s.departure_date)}{s.scheduled_departure_local ? ` · sched. ${localTime(s.scheduled_departure_local)}` : ''}</span></span>
                    {s.schedule_instance_key && <Link className="text-xs font-semibold text-aero-300" to={`/flight/${s.departure_date}/${encodeURIComponent(s.schedule_instance_key)}`}>Live status</Link>}
                    <button onClick={() => removeSaved(s.id)} className="text-xs text-haze-500 hover:text-rose-300">Remove</button>
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <Section title="Search history" count={searches.length}>
            {searches.length === 0 ? <p className="text-sm text-haze-500">Searches you make while signed in appear here.</p> : (
              <ul className="divide-y divide-white/[0.05]">
                {searches.map((s) => (
                  <li key={s.id} className="flex items-center justify-between py-2.5 text-sm">
                    {s.origin_iata && s.destination_iata
                      ? <Link to={`/flights/results?from=${s.origin_iata}&to=${s.destination_iata}&date=${s.departure_date}`} className="font-mono text-white hover:text-aero-300">{s.origin_iata} → {s.destination_iata}</Link>
                      : <span className="font-mono text-white">{s.carrier_iata}{s.flight_number}</span>}
                    <span className="text-xs text-haze-500">{longDate(s.departure_date)} · {s.result_count ?? 0} results</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
        <div className="space-y-4">
          <Section title="Price alerts" count={alerts.length}>
            <p className="mb-3 text-xs text-haze-500">Alerts are stored now and will be evaluated once a fares provider is connected (Phase 3).</p>
            <form onSubmit={addAlert} className="space-y-3">
              <AirportInput label="From" value={na.from} onChange={(x) => setNa({ ...na, from: x })} />
              <AirportInput label="To" value={na.to} onChange={(x) => setNa({ ...na, to: x })} icon="arr" />
              <div className="grid grid-cols-2 gap-2">
                <input type="date" className="field [color-scheme:dark]" value={na.date} onChange={(e) => setNa({ ...na, date: e.target.value })} aria-label="Date (optional)" />
                <input type="number" min="1" className="field" placeholder="Target USD" value={na.price} onChange={(e) => setNa({ ...na, price: e.target.value })} />
              </div>
              <button className="btn-primary w-full">Add alert</button>
            </form>
            <ul className="mt-4 space-y-2">
              {alerts.map((a) => (
                <li key={a.id} className="flex items-center justify-between rounded-lg bg-night-800/60 px-3 py-2 text-sm">
                  <span className="font-mono text-white">{a.origin_iata} → {a.destination_iata}{a.target_price ? <span className="ml-2 text-xs text-haze-400">≤ {a.currency} {a.target_price}</span> : null}</span>
                  <button onClick={() => removeAlert(a.id)} className="text-xs text-haze-500 hover:text-rose-300">Delete</button>
                </li>
              ))}
            </ul>
          </Section>
          <Section title="Notifications" count={notes.filter((n) => !n.read_at).length}>
            {notes.length === 0 ? <p className="text-sm text-haze-500">No notifications yet.</p> : notes.map((n) => (
              <div key={n.id} className="border-b border-white/[0.05] py-2 last:border-0"><p className="text-sm font-semibold text-white">{n.title}</p>{n.body && <p className="text-xs text-haze-400">{n.body}</p>}</div>
            ))}
          </Section>
        </div>
      </div>
    </>
  );
}
