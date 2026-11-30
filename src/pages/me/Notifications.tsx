import { Link } from 'react-router-dom';
import { deleteNotification, markAllRead, markRead, useNotifications, type NotificationKind } from '../../lib/userData';
import { Empty, fmtDate, Section } from '../../components/me/MeLayout';

const LABEL: Record<NotificationKind, string> = { target_reached: 'Target fare reached', price_dropped: 'Price dropped', saved_flight_updated: 'Saved flight updated', departure_reminder: 'Departure reminder', flight_status: 'Flight status' };

export default function Notifications() {
  const notes = useNotifications();
  const unread = notes.filter((n) => !n.readAt).length;
  return (
    <Section title="Notification centre" count={unread} action={unread > 0 && <button onClick={markAllRead} className="text-xs font-semibold text-aero-600">Mark all as read</button>}>
      {notes.length === 0 ? <Empty>No notifications yet. You'll see price alerts, saved-flight updates and departure reminders here.</Empty> : (
        <ul className="divide-y divide-white/[0.08]">{notes.map((n) => (
          <li key={n.id} className={`flex gap-3 py-3 ${n.readAt ? '' : ''}`}>
            <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.readAt ? 'bg-transparent' : 'bg-aero-500'}`} aria-label={n.readAt ? 'Read' : 'Unread'} />
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-haze-500">{LABEL[n.kind]} · {fmtDate(n.createdAt)}</p>
              <p className={`text-sm ${n.readAt ? 'text-haze-200' : 'font-semibold text-white'}`}>{n.title}</p>
              <p className="text-xs text-haze-400">{n.body}</p>
              <div className="mt-1.5 flex gap-3 text-xs">
                {n.href && <Link to={n.href} onClick={() => markRead(n.id)} className="font-semibold text-aero-600">Open</Link>}
                {!n.readAt && <button onClick={() => markRead(n.id)} className="text-haze-400">Mark as read</button>}
                <button onClick={() => deleteNotification(n.id)} className="text-rose-600">Delete</button>
              </div>
            </div>
          </li>))}</ul>
      )}
    </Section>
  );
}
