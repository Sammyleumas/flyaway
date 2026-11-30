import { createContext, useCallback, useContext, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { LogoMark } from '../../components/Logo';
import { AdminError, adminGet, hasAdminToken, setAdminToken } from '../../lib/adminApi';
import { AdminActivity, AdminAlerts, AdminAnalytics, AdminApiMonitoring, AdminOverview, AdminSettings } from './AdminPages';

export type Range = 'today' | '7d' | '30d' | '90d';
interface Ctx { range: Range; setRange: (r: Range) => void; refreshKey: number; refresh: () => void; signOut: () => void }
const AdminCtx = createContext<Ctx>(null as never);
export const useAdmin = () => useContext(AdminCtx);

/** Fetch helper bound to the current range + refresh key. */
export function useAdminData<T>(path: string, params: Record<string, string | undefined> = {}) {
  const { range, refreshKey, signOut } = useAdmin();
  const [state, setState] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: true });
  const key = JSON.stringify(params);
  useEffect(() => {
    let cancel = false;
    setState((s) => ({ ...s, loading: true }));
    adminGet<T>(path, { range, ...params })
      .then((data) => { if (!cancel) setState({ data, loading: false }); })
      .catch((e) => { if (cancel) return; if (e instanceof AdminError && e.status === 401) signOut(); setState({ error: e.message, loading: false }); });
    return () => { cancel = true; };
  }, [path, range, refreshKey, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}

function Gate({ onOk }: { onOk: () => void }) {
  const [t, setT] = useState(''); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null); setAdminToken(t.trim());
    try { await adminGet('config'); onOk(); }
    catch (x) {
      setAdminToken(null);
      const s = x instanceof AdminError ? x.status : 0;
      setErr(s === 404 ? 'Admin is disabled on this deployment (ADMIN_API_TOKEN is not set).' : s === 403 ? (x as Error).message : s === 429 ? 'Too many attempts. Wait a minute and try again.' : s === 401 ? 'That token was not accepted.' : 'Could not reach the admin API.');
    } finally { setBusy(false); }
  };
  return (
    <div className="grid min-h-screen place-items-center bg-night-950 px-4">
      <form onSubmit={submit} className="card w-full max-w-sm p-6">
        <div className="flex items-center gap-2"><LogoMark /><span className="font-extrabold tracking-[0.2em] text-white">FLYAWAY</span><span className="ml-auto rounded bg-navy-900 px-2 py-0.5 text-[10px] font-bold text-snow">ADMIN</span></div>
        <h1 className="mt-5 text-lg font-bold text-white">Administrator access</h1>
        <p className="mt-1 text-xs text-haze-400">Enter the admin token configured on the server. It is verified server-side and kept only in this tab's memory.</p>
        <label className="label mt-4" htmlFor="tok">Admin token</label>
        <input id="tok" type="password" autoComplete="off" className="field" value={t} onChange={(e) => setT(e.target.value)} />
        {err && <p role="alert" className="mt-2 text-sm text-rose-600">{err}</p>}
        <button className="btn-primary mt-4 w-full" disabled={busy || t.length < 8}>{busy ? 'Verifying…' : 'Continue'}</button>
        <p className="mt-4 text-[11px] text-haze-500">Development-mode admin: protected by a shared server-side token, not user accounts. See README before enabling it in production.</p>
        <Link to="/" className="mt-3 block text-center text-xs text-aero-600">← Back to FLYAWAY</Link>
      </form>
    </div>
  );
}

const NAV: [string, string, string][] = [
  ['overview', 'Overview', 'M4 13h6V4H4zm0 7h6v-5H4zm10 0h6v-9h-6zm0-16v5h6V4z'],
  ['analytics', 'Analytics', 'M4 20V10m6 10V4m6 16v-7m4 7H2'],
  ['api-monitoring', 'API Monitoring', 'M3 12h4l3-8 4 16 3-8h4'],
  ['activity', 'Search Activity', 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm9 16-4-4'],
  ['alerts', 'Price Alerts', 'M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9'],
  ['settings', 'Settings', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14.5 3h-5l-.4 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2l.4 2.6h5l.4-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z'],
];

function Shell({ children }: { children: ReactNode }) {
  const { range, setRange, refresh, signOut } = useAdmin();
  const [open, setOpen] = useState(false);
  return (
    <div className="min-h-screen bg-night-950 lg:grid lg:grid-cols-[232px_1fr]">
      <aside className={`theme-dark fixed inset-y-0 left-0 z-40 w-[232px] bg-navy-900 p-4 text-haze-200 transition-transform lg:static lg:translate-x-0 ${open ? 'translate-x-0' : '-translate-x-full'}`} aria-label="Admin navigation">
        <div className="flex items-center gap-2 px-2 py-1"><LogoMark /><span className="font-extrabold tracking-[0.18em] text-white">FLYAWAY</span></div>
        <p className="mt-1 px-2 text-[10px] font-bold uppercase tracking-[0.2em] text-cyan-300">Admin</p>
        <nav className="mt-6 space-y-1">
          {NAV.map(([to, label, d]) => (
            <NavLink key={to} to={`/admin/${to}`} onClick={() => setOpen(false)} className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${isActive ? 'bg-white/10 text-white' : 'text-haze-300 hover:text-white'}`}>
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><path d={d} /></svg>{label}
            </NavLink>
          ))}
        </nav>
        <div className="absolute inset-x-4 bottom-4 space-y-2 text-xs">
          <Link to="/" className="block rounded-lg px-3 py-2 text-haze-300 hover:text-white">← Back to site</Link>
          <button onClick={signOut} className="w-full rounded-lg px-3 py-2 text-left text-haze-300 hover:text-white">Sign out</button>
        </div>
      </aside>
      {open && <div className="fixed inset-0 z-30 bg-navy-950/50 lg:hidden" onClick={() => setOpen(false)} />}
      <div className="min-w-0">
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-white/[0.1] bg-night-900/95 px-4 py-3 backdrop-blur sm:px-6">
          <button className="rounded-lg p-1.5 text-haze-300 lg:hidden" onClick={() => setOpen(true)} aria-label="Open navigation"><svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 7h16M4 12h16M4 17h16" /></svg></button>
          <div role="radiogroup" aria-label="Date range" className="flex rounded-full border border-white/[0.12] p-0.5 text-xs font-semibold">
            {(['today', '7d', '30d', '90d'] as Range[]).map((r) => <button key={r} role="radio" aria-checked={range === r} onClick={() => setRange(r)} className={`rounded-full px-3 py-1 ${range === r ? 'bg-navy-900 text-snow' : 'text-haze-400'}`}>{{ today: 'Today', '7d': '7 days', '30d': '30 days', '90d': '90 days' }[r]}</button>)}
          </div>
          <button onClick={refresh} className="btn-ghost ml-auto !px-3 !py-1.5 text-xs">↻ Refresh</button>
        </header>
        <main className="px-4 py-6 sm:px-6">{children}</main>
      </div>
    </div>
  );
}

export default function AdminApp() {
  const [authed, setAuthed] = useState(hasAdminToken());
  const [range, setRange] = useState<Range>('7d');
  const [refreshKey, setKey] = useState(0);
  const signOut = useCallback(() => { setAdminToken(null); setAuthed(false); }, []);
  if (!authed) return <Gate onOk={() => setAuthed(true)} />;
  return (
    <AdminCtx.Provider value={{ range, setRange, refreshKey, refresh: () => setKey((k) => k + 1), signOut }}>
      <Shell>
        <Routes>
          <Route index element={<Navigate to="overview" replace />} />
          <Route path="overview" element={<AdminOverview />} />
          <Route path="analytics" element={<AdminAnalytics />} />
          <Route path="api-monitoring" element={<AdminApiMonitoring />} />
          <Route path="activity" element={<AdminActivity />} />
          <Route path="alerts" element={<AdminAlerts />} />
          <Route path="settings" element={<AdminSettings />} />
          <Route path="*" element={<Navigate to="overview" replace />} />
        </Routes>
      </Shell>
    </AdminCtx.Provider>
  );
}
