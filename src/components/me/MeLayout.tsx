import { NavLink, Outlet } from 'react-router-dom';
import { useNotifications, storageAvailable } from '../../lib/userData';

const TABS = [['/me', 'Overview', true], ['/me/flights', 'My Flights'], ['/me/searches', 'Saved Searches'], ['/me/alerts', 'Price Alerts'], ['/me/notifications', 'Notifications'], ['/me/settings', 'Settings'], ['/me/account', 'Account']] as const;

export function GuestBadge() {
  return <span className="inline-flex items-center gap-1.5 rounded-full bg-night-800 px-2.5 py-1 text-[11px] font-semibold text-haze-300 ring-1 ring-white/[0.1]"><span className="h-1.5 w-1.5 rounded-full bg-amber-500" />Guest mode · saved on this device</span>;
}

export default function MeLayout() {
  const unread = useNotifications().filter((n) => !n.readAt).length;
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold text-white">My FLYAWAY</h1>
        <GuestBadge />
      </div>
      {!storageAvailable() && <p role="alert" className="mt-3 rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-800">Browser storage is unavailable (private mode or blocked). Anything you save will be lost when you close this tab.</p>}
      <nav aria-label="Account sections" className="-mx-4 mt-5 overflow-x-auto px-4">
        <ul className="flex min-w-max gap-1 border-b border-white/[0.1]">
          {TABS.map(([to, label, end]) => (
            <li key={to}><NavLink to={to} end={!!end} className={({ isActive }) => `relative inline-flex items-center gap-1.5 px-3.5 py-2.5 text-sm font-semibold transition ${isActive ? 'text-aero-600 after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 after:bg-aero-500' : 'text-haze-400 hover:text-white'}`}>
              {label}{label === 'Notifications' && unread > 0 && <span className="rounded-full bg-aero-500 px-1.5 text-[10px] text-snow">{unread}</span>}
            </NavLink></li>
          ))}
        </ul>
      </nav>
      <div className="mt-6"><Outlet /></div>
    </div>
  );
}

export function Section({ title, action, children, count }: { title: string; action?: React.ReactNode; children: React.ReactNode; count?: number }) {
  return (
    <section className="card p-5 sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-[0.14em] text-haze-300">{title}{count != null && <span className="rounded-full bg-night-800 px-2 py-0.5 text-[10px] text-haze-400">{count}</span>}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
export const Empty = ({ children }: { children: React.ReactNode }) => <p className="text-sm text-haze-500">{children}</p>;
export const fmtDate = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '—');
