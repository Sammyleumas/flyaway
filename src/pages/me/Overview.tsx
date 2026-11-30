import { Link } from 'react-router-dom';
import { useAlerts, useNotifications, useSavedFares, useSavedSearches, useReminders } from '../../lib/userData';
import { Empty, fmtDate, Section } from '../../components/me/MeLayout';

export default function Overview() {
  const fares = useSavedFares(), searches = useSavedSearches(), alerts = useAlerts(), notes = useNotifications(), reminders = useReminders();
  const stats: [string, number, string][] = [
    ['Saved flights', fares.length, '/me/flights'], ['Saved searches', searches.length, '/me/searches'],
    ['Active price alerts', alerts.filter((a) => a.status === 'active').length, '/me/alerts'], ['Unread notifications', notes.filter((n) => !n.readAt).length, '/me/notifications'],
  ];
  const upcoming = reminders.filter((r) => r.status === 'scheduled').slice(0, 3);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map(([l, v, to]) => <Link key={l} to={to} className="card p-4 transition hover:border-aero-500/50"><p className="text-xs font-semibold text-haze-400">{l}</p><p className="mt-1 text-2xl font-extrabold text-white">{v}</p></Link>)}
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="Recent notifications" action={<Link to="/me/notifications" className="text-xs font-semibold text-aero-600">View all</Link>}>
          {notes.length === 0 ? <Empty>No notifications yet. Price alerts and reminders appear here.</Empty> : (
            <ul className="divide-y divide-white/[0.08]">{notes.slice(0, 4).map((n) => <li key={n.id} className="py-2.5"><p className={`text-sm ${n.readAt ? 'text-haze-300' : 'font-semibold text-white'}`}>{n.title}</p><p className="text-[11px] text-haze-500">{fmtDate(n.createdAt)}</p></li>)}</ul>
          )}
        </Section>
        <Section title="Upcoming reminders" action={<Link to="/me/flights" className="text-xs font-semibold text-aero-600">Manage</Link>}>
          {upcoming.length === 0 ? <Empty>No reminders scheduled. Add one from a saved flight.</Empty> : (
            <ul className="divide-y divide-white/[0.08]">{upcoming.map((r) => <li key={r.id} className="flex justify-between py-2.5 text-sm"><span className="font-semibold text-white">{r.label} · {r.from} → {r.to}</span><span className="text-haze-400">{fmtDate(r.dueAt)}</span></li>)}</ul>
          )}
        </Section>
      </div>
      <p className="text-xs text-haze-500">Your saved data lives in this browser only. Price alerts and reminders run while FLYAWAY is open; they can't reach you when it's closed, and they don't sync to other devices.</p>
    </div>
  );
}
