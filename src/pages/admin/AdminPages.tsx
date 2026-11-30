import { useState, type ReactNode } from 'react';
import { BarSeries, Donut, LineSeries, TopList } from '../../components/admin/charts';
import { adminGet } from '../../lib/adminApi';
import { useAdmin, useAdminData } from './AdminApp';

// ---------- types (mirror server/admin) ----------
interface Meta { dataSource: string; instance: string; collectingSince: string; bufferedEvents: number; note: string }
type Status = 'operational' | 'degraded' | 'unavailable' | 'not_configured' | 'unknown';
interface ProviderH { id: string; name: string; usedFor: string; status: Status; configured: boolean | 'anonymous'; requests: number; successes: number; errors: number; avgResponseMs: number | null; p95ResponseMs: number | null; lastSuccessAt: string | null; lastFailureAt: string | null; latestErrorCategory: string | null; availability: { hour: string; requests: number; successRate: number }[] }
interface Top { key: string; count: number }
interface Metrics {
  totals: { searches: number; searchesToday: number; searchesWeek: number; searchesMonth: number; successful: number; failed: number; requests: number };
  series: { day: string; searches: number; ok: number; failed: number; avgMs: number | null }[];
  topRoutes: Top[]; topOrigins: Top[]; topDestinations: Top[]; topAirlines: Top[]; topTravelDates: Top[];
  fareActivity: { searches: number; successful: number; empty: number; providerErrors: number; invalid: number };
  trackingActivity: { requests: number; successful: number; unavailable: number; failed: number; stalePositions: number; demo: number };
  alertMonitoring: { requests: number; successful: number; failed: number; lastRunAt: string | null };
  outcomes: { ok: number; clientErrors: number; serverErrors: number };
}
interface Overview extends Meta { metrics: Metrics; providers: ProviderH[]; users: { registered: null; guestSessions: null; savedFlights: null; activeAlerts: null; reason: string } }

const NA = 'Data not available';
const t = (iso: string | null) => (iso ? new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '—');
const ms = (v: number | null) => (v == null ? '—' : `${v.toLocaleString()} ms`);

function Card({ title, children, action, className = '' }: { title: string; children: ReactNode; action?: ReactNode; className?: string }) {
  return <section className={`card p-5 ${className}`}><div className="mb-4 flex items-center justify-between gap-2"><h2 className="text-sm font-bold text-white">{title}</h2>{action}</div>{children}</section>;
}
function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return <div className="card p-4"><p className="text-xs font-medium text-haze-400">{label}</p><p className="mt-1 text-2xl font-extrabold text-white">{value}</p>{hint && <p className="mt-0.5 text-[11px] text-haze-500">{hint}</p>}</div>;
}
function DataNote({ m }: { m?: Meta }) {
  if (!m) return null;
  return <p className="mb-5 rounded-xl border border-white/[0.1] bg-night-900 px-4 py-3 text-xs text-haze-400"><span className="font-semibold text-haze-200">Live measurements from instance {m.instance}</span> · collecting since {t(m.collectingSince)} · {m.bufferedEvents} events buffered. {m.note}</p>;
}
const STATUS_STYLE: Record<Status, string> = { operational: 'bg-emerald-50 text-emerald-700 ring-emerald-200', degraded: 'bg-amber-50 text-amber-800 ring-amber-200', unavailable: 'bg-rose-50 text-rose-700 ring-rose-200', not_configured: 'bg-slate-100 text-slate-600 ring-slate-200', unknown: 'bg-slate-100 text-slate-600 ring-slate-200' };
const STATUS_LABEL: Record<Status, string> = { operational: 'Operational', degraded: 'Degraded', unavailable: 'Unavailable', not_configured: 'Not configured', unknown: 'Unknown' };
export function StatusPill({ s }: { s: Status }) { return <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${STATUS_STYLE[s]}`}><span className="h-1.5 w-1.5 rounded-full bg-current" />{STATUS_LABEL[s]}</span>; }
function Loading({ s }: { s: { loading: boolean; error?: string } }) {
  if (s.error) return <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">Could not load admin data: {s.error}</p>;
  return s.loading ? <div className="grid gap-3 sm:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-24" />)}</div> : null;
}
const Title = ({ children, sub }: { children: ReactNode; sub: string }) => <div className="mb-4"><h1 className="text-xl font-extrabold text-white">{children}</h1><p className="text-sm text-haze-400">{sub}</p></div>;

// ---------- Overview ----------
export function AdminOverview() {
  const s = useAdminData<Overview>('overview');
  const d = s.data;
  return (
    <div>
      <Title sub="Platform activity, API performance and user activity">Overview</Title>
      <DataNote m={d} />
      {!d ? <Loading s={s} /> : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
            <Stat label="Searches (range)" value={d.metrics.totals.searches} /><Stat label="Today" value={d.metrics.totals.searchesToday} />
            <Stat label="This week" value={d.metrics.totals.searchesWeek} /><Stat label="This month" value={d.metrics.totals.searchesMonth} />
            <Stat label="Successful" value={d.metrics.totals.successful} /><Stat label="Failed" value={d.metrics.totals.failed} />
          </div>
          <div className="grid gap-5 lg:grid-cols-3">
            <Card title="API providers" className="lg:col-span-2">
              <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-sm">
                <thead className="text-left text-[11px] uppercase tracking-wider text-haze-500"><tr><th className="pb-2">Provider</th><th>Status</th><th>Requests</th><th>Failed</th><th>Avg</th><th>Last success</th></tr></thead>
                <tbody className="divide-y divide-white/[0.08]">{d.providers.map((p) => (
                  <tr key={p.id}><td className="py-2.5 font-semibold text-white">{p.name}</td><td><StatusPill s={p.status} /></td><td className="font-mono">{p.requests}</td><td className="font-mono">{p.errors}</td><td className="font-mono">{ms(p.avgResponseMs)}</td><td className="text-xs text-haze-400">{t(p.lastSuccessAt)}</td></tr>))}</tbody>
              </table></div>
            </Card>
            <Card title="User activity">
              <dl className="space-y-2 text-sm">{['Registered users', 'Guest sessions', 'Saved flights', 'Active price alerts'].map((k) => <div key={k} className="flex justify-between"><dt className="text-haze-400">{k}</dt><dd className="text-haze-500">{NA}</dd></div>)}</dl>
              <p className="mt-3 text-[11px] text-haze-500">{d.users.reason}</p>
            </Card>
          </div>
          <div className="grid gap-5 lg:grid-cols-3">
            <Card title="Most searched routes"><TopList items={d.metrics.topRoutes} /></Card>
            <Card title="Top departure airports"><TopList items={d.metrics.topOrigins} /></Card>
            <Card title="Top destinations"><TopList items={d.metrics.topDestinations} /></Card>
            <Card title="Most requested airlines"><TopList items={d.metrics.topAirlines} empty="No airline-specific searches recorded" /></Card>
            <Card title="Popular travel dates"><TopList items={d.metrics.topTravelDates} /></Card>
            <Card title="Searches per day"><BarSeries label="Searches per day" data={d.metrics.series.map((x) => ({ x: x.day.slice(5), a: x.searches }))} /></Card>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------- Analytics ----------
export function AdminAnalytics() {
  const s = useAdminData<Overview>('overview');
  const m = s.data?.metrics;
  const empty = m && m.totals.requests === 0;
  return (
    <div>
      <Title sub="Charts are generated only from requests recorded by this deployment">Analytics</Title>
      <DataNote m={s.data} />
      {!m ? <Loading s={s} /> : empty ? <Card title="No data yet"><p className="text-sm text-haze-400">No requests have been recorded in this range on this instance. Analytics fill in as people use FLYAWAY; for durable history connect a log drain (see README).</p></Card> : (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card title="Flight & fare searches per day"><BarSeries label="Searches per day" data={m.series.map((x) => ({ x: x.day.slice(5), a: x.searches }))} /></Card>
          <Card title="Requests: successful vs failed"><BarSeries label="Successful vs failed requests per day" data={m.series.map((x) => ({ x: x.day.slice(5), a: x.ok, b: x.failed }))} /><p className="mt-2 text-[11px] text-haze-500"><span className="text-aero-600">■</span> successful <span className="ml-2 text-rose-600">■</span> failed</p></Card>
          <Card title="Average upstream response time"><LineSeries label="Average response time per day" unit=" ms" data={m.series.map((x) => ({ x: x.day.slice(5), y: x.avgMs }))} /></Card>
          <Card title="Request outcomes"><Donut label="Request outcomes" parts={[{ name: 'Successful', value: m.outcomes.ok, color: '#1F6FEB' }, { name: 'Client/provider errors (4xx)', value: m.outcomes.clientErrors, color: '#F5B84B' }, { name: 'Server/upstream errors (5xx)', value: m.outcomes.serverErrors, color: '#E5484D' }]} /></Card>
          <Card title="Fare search activity (Ignav)">
            <Donut label="Fare search outcomes" parts={[{ name: 'With results', value: m.fareActivity.successful, color: '#1F6FEB' }, { name: 'Empty results', value: m.fareActivity.empty, color: '#3DD6E6' }, { name: 'Provider errors', value: m.fareActivity.providerErrors, color: '#E5484D' }, { name: 'Invalid requests', value: m.fareActivity.invalid, color: '#94A3B8' }]} />
          </Card>
          <Card title="Aircraft tracking activity">
            <dl className="grid grid-cols-2 gap-3 text-sm">{[['Tracking requests', m.trackingActivity.requests], ['Successful retrievals', m.trackingActivity.successful], ['Aircraft not found', m.trackingActivity.unavailable], ['Failed requests', m.trackingActivity.failed], ['Stale positions returned', m.trackingActivity.stalePositions], ['Demo-mode requests', m.trackingActivity.demo]].map(([k, v]) => <div key={k as string} className="rounded-lg bg-night-800 p-3"><dt className="text-[11px] text-haze-400">{k}</dt><dd className="text-lg font-bold text-white">{v}</dd></div>)}</dl>
          </Card>
        </div>
      )}
    </div>
  );
}

// ---------- API monitoring ----------
interface ProbeResult { provider: string; ok: boolean; status: number; durationMs: number; errorCategory: string | null; correlationId: string; at: string; message?: string }
interface ErrRow { at: string; route: string; provider: string; category: string | null; status: number | null; severity: 'warning' | 'error'; description: string; correlationId: string }
export function AdminApiMonitoring() {
  const s = useAdminData<Overview>('overview');
  const [f, setF] = useState<{ provider?: string; severity?: string; category?: string }>({});
  const errs = useAdminData<Meta & { errors: ErrRow[] }>('errors', f);
  const { refresh } = useAdmin();
  const [probe, setProbe] = useState<Record<string, ProbeResult | string>>({});
  const runProbe = async (id: string) => {
    if (!confirm(`Send one controlled test request to ${id}? ${id === 'opensky' ? 'Uses ~1 OpenSky credit.' : 'This may count against your paid API quota.'}`)) return;
    setProbe((p) => ({ ...p, [id]: 'running' }));
    try { const r = await adminGet<ProbeResult>('probe', { provider: id }); setProbe((p) => ({ ...p, [id]: r })); refresh(); }
    catch (e) { setProbe((p) => ({ ...p, [id]: (e as Error).message })); }
  };
  return (
    <div>
      <Title sub="Status is derived from real request outcomes, never from a homepage ping">API Monitoring</Title>
      <DataNote m={s.data} />
      {!s.data ? <Loading s={s} /> : (
        <div className="space-y-5">
          <div className="grid gap-5 lg:grid-cols-3">{s.data.providers.map((p) => {
            const pr = probe[p.id];
            return (
              <Card key={p.id} title={p.name} action={<StatusPill s={p.status} />}>
                <p className="-mt-2 mb-3 text-xs text-haze-400">{p.usedFor}</p>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                  {[['Configured', p.configured === 'anonymous' ? 'Anonymous access' : p.configured ? 'Yes' : 'No'], ['Requests', p.requests], ['Errors', p.errors], ['Avg / p95', `${ms(p.avgResponseMs)} / ${ms(p.p95ResponseMs)}`], ['Last success', t(p.lastSuccessAt)], ['Last failure', t(p.lastFailureAt)], ['Latest error', p.latestErrorCategory ?? '—']].map(([k, v]) => <div key={k as string}><dt className="text-[11px] text-haze-500">{k}</dt><dd className="font-medium text-white">{v}</dd></div>)}
                </dl>
                <div className="mt-4"><p className="mb-1 text-[11px] text-haze-500">Availability, last 24 h (hours with requests)</p>
                  {p.availability.length ? <div className="flex h-6 gap-0.5">{p.availability.map((h) => <span key={h.hour} title={`${h.hour}: ${Math.round(h.successRate * 100)}% of ${h.requests}`} className="flex-1 rounded-sm" style={{ background: h.successRate >= 0.95 ? '#1F6FEB' : h.successRate >= 0.5 ? '#F5B84B' : '#E5484D' }} />)}</div> : <p className="text-xs text-haze-500">{NA}</p>}
                </div>
                <button onClick={() => runProbe(p.id)} disabled={pr === 'running' || p.configured === false} className="btn-ghost mt-4 w-full !py-2 text-xs">{pr === 'running' ? 'Testing…' : 'Run controlled test request'}</button>
                {pr && pr !== 'running' && <p className="mt-2 text-xs text-haze-400">{typeof pr === 'string' ? pr : pr.message ?? `${pr.ok ? '✓' : '✕'} HTTP ${pr.status} in ${pr.durationMs} ms${pr.errorCategory ? ` · ${pr.errorCategory}` : ''} · ${pr.correlationId.slice(0, 8)}`}</p>}
              </Card>);
          })}</div>
          <Card title="Recent errors" action={
            <div className="flex flex-wrap gap-2 text-xs">
              <select aria-label="Provider" className="rounded-lg border border-white/[0.12] bg-night-900 px-2 py-1" value={f.provider ?? ''} onChange={(e) => setF({ ...f, provider: e.target.value || undefined })}><option value="">All providers</option>{['ignav', 'opensky', 'oag', 'demo', 'frontend', 'internal'].map((x) => <option key={x}>{x}</option>)}</select>
              <select aria-label="Severity" className="rounded-lg border border-white/[0.12] bg-night-900 px-2 py-1" value={f.severity ?? ''} onChange={(e) => setF({ ...f, severity: e.target.value || undefined })}><option value="">All severities</option><option value="error">Error</option><option value="warning">Warning</option></select>
              <select aria-label="Category" className="rounded-lg border border-white/[0.12] bg-night-900 px-2 py-1" value={f.category ?? ''} onChange={(e) => setF({ ...f, category: e.target.value || undefined })}><option value="">All categories</option>{['timeout', 'upstream_unavailable', 'unauthorized', 'rate_limited', 'bad_request', 'invalid_response', 'not_found', 'not_configured', 'upstream_error', 'unexpected_server_error', 'frontend_error'].map((x) => <option key={x}>{x}</option>)}</select>
            </div>}>
            {!errs.data ? <Loading s={errs} /> : errs.data.errors.length === 0 ? <p className="text-sm text-haze-500">No errors recorded for these filters.</p> : (
              <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-sm">
                <thead className="text-left text-[11px] uppercase tracking-wider text-haze-500"><tr><th className="pb-2">Time</th><th>Endpoint</th><th>Provider</th><th>Category</th><th>HTTP</th><th>Severity</th><th>Description</th><th>Correlation ID</th></tr></thead>
                <tbody className="divide-y divide-white/[0.08]">{errs.data.errors.map((e) => (
                  <tr key={e.correlationId}><td className="whitespace-nowrap py-2 text-xs text-haze-400">{t(e.at)}</td><td className="font-mono text-xs">{e.route}</td><td>{e.provider}</td><td className="font-mono text-xs">{e.category}</td><td className="font-mono">{e.status ?? '—'}</td>
                    <td><span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${e.severity === 'error' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-800'}`}>{e.severity}</span></td>
                    <td className="max-w-[260px] truncate text-xs text-haze-300" title={e.description}>{e.description}</td><td className="font-mono text-[11px] text-haze-400">{e.correlationId.slice(0, 8)}</td></tr>))}</tbody>
              </table></div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}

// ---------- Search activity ----------
interface Row { at: string; provider: string; origin: string | null; destination: string | null; travelDate: string | null; trip: string | null; cabin: string | null; pax: number | null; results: number | null; status: string | null; cache: string | null }
export function AdminActivity() {
  const [f, setF] = useState<{ origin?: string; destination?: string; trip?: string; status?: string }>({});
  const s = useAdminData<Meta & { searches: Row[] }>('activity', f);
  const iata = (v: string) => (v.length === 3 ? v.toUpperCase() : undefined);
  return (
    <div>
      <Title sub="Aggregate search attributes only — no names, emails, IP addresses or passenger details are recorded">Search Activity</Title>
      <DataNote m={s.data} />
      <div className="mb-4 flex flex-wrap gap-2 text-sm">
        <input aria-label="Origin" placeholder="Origin (IATA)" maxLength={3} className="field !w-36 !py-2 uppercase" onChange={(e) => setF({ ...f, origin: iata(e.target.value) })} />
        <input aria-label="Destination" placeholder="Destination" maxLength={3} className="field !w-36 !py-2 uppercase" onChange={(e) => setF({ ...f, destination: iata(e.target.value) })} />
        <select aria-label="Trip type" className="field !w-40 !py-2" onChange={(e) => setF({ ...f, trip: e.target.value || undefined })}><option value="">All trip types</option><option value="oneway">One-way</option><option value="return">Round trip</option></select>
        <select aria-label="Status" className="field !w-40 !py-2" onChange={(e) => setF({ ...f, status: e.target.value || undefined })}><option value="">All statuses</option><option value="ok">Successful</option><option value="failed">Failed</option></select>
      </div>
      {!s.data ? <Loading s={s} /> : s.data.searches.length === 0 ? <Card title="No searches"><p className="text-sm text-haze-500">No searches match these filters in the selected range on this instance.</p></Card> : (
        <div className="card overflow-x-auto"><table className="w-full min-w-[820px] text-sm">
          <thead className="bg-night-800 text-left text-[11px] uppercase tracking-wider text-haze-500"><tr>{['Time', 'Provider', 'Origin', 'Destination', 'Travel date', 'Trip', 'Cabin', 'Pax', 'Results', 'Status'].map((h) => <th key={h} className="px-4 py-2.5">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-white/[0.08]">{s.data.searches.map((r, i) => (
            <tr key={i}><td className="whitespace-nowrap px-4 py-2 text-xs text-haze-400">{t(r.at)}</td><td className="px-4">{r.provider}</td><td className="px-4 font-mono">{r.origin ?? '—'}</td><td className="px-4 font-mono">{r.destination ?? '—'}</td><td className="px-4">{r.travelDate ?? '—'}</td><td className="px-4">{r.trip ?? '—'}</td><td className="px-4">{r.cabin ?? '—'}</td><td className="px-4">{r.pax ?? '—'}</td><td className="px-4 font-mono">{r.results ?? '—'}</td>
              <td className="px-4"><span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${r.status === 'ok' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>{r.status}</span>{r.cache === 'HIT' && <span className="ml-1 text-[10px] text-haze-500">cached</span>}</td></tr>))}</tbody>
        </table></div>
      )}
    </div>
  );
}

// ---------- Price alerts ----------
export function AdminAlerts() {
  const s = useAdminData<Overview>('overview');
  const a = s.data?.metrics.alertMonitoring;
  return (
    <div>
      <Title sub="Monitoring requests generated by guest price alerts and saved-flight checks">Price Alerts</Title>
      <DataNote m={s.data} />
      {!a ? <Loading s={s} /> : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Active alerts" value={<span className="text-base font-semibold text-haze-500">{NA}</span>} hint="Alerts are stored in each visitor's browser" />
            <Stat label="Triggered / paused alerts" value={<span className="text-base font-semibold text-haze-500">{NA}</span>} />
            <Stat label="Monitoring checks (Ignav requests)" value={a.requests} hint={`${a.successful} successful · ${a.failed} failed`} />
            <Stat label="Last monitoring check" value={<span className="text-base">{t(a.lastRunAt)}</span>} />
          </div>
          <Card title="Monitoring limitations">
            <ul className="list-disc space-y-1.5 pl-5 text-sm text-haze-300">
              <li>Price alerts are guest data in each visitor's browser and are checked only while FLYAWAY is open there. The server sees the resulting Ignav requests (tagged <code className="font-mono text-xs">X-Flyaway-Source: alert-check</code>), not the alerts themselves.</li>
              <li>Scheduled monitoring (<code className="font-mono text-xs">/api/cron/price-alerts</code>) is implemented but returns <em>not configured</em> until a shared alert store and user accounts exist. Cross-device or background alerts are therefore <strong>not running</strong>.</li>
              <li>Counts above come from this instance's in-memory buffer and reset when it is recycled.</li>
            </ul>
          </Card>
        </div>
      )}
    </div>
  );
}

// ---------- Settings ----------
interface Config { platformName: string; tagline: string; defaultCurrency: string; defaultCabin: string; searchOptions: { tripTypes: string[]; cabins: string[]; maxPassengers: number; passengerTypes: string[] }; integrations: { id: string; name: string; usedFor: string; configured: boolean | 'anonymous' }[]; trackingMode: string; monitoring: Record<string, unknown>; maintenanceMode: boolean; environment: string; secretsNote: string }
export function AdminSettings() {
  const s = useAdminData<Config>('config');
  const c = s.data;
  const row = (k: string, v: ReactNode) => <div key={k} className="flex justify-between gap-4 py-2.5 text-sm"><dt className="text-haze-400">{k}</dt><dd className="text-right font-medium text-white">{v}</dd></div>;
  return (
    <div>
      <Title sub="Read-only view of the running configuration. Secret values are never shown.">Settings</Title>
      {!c ? <Loading s={s} /> : (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card title="Platform"><dl className="divide-y divide-white/[0.08]">{[row('Platform name', c.platformName), row('Tagline', c.tagline), row('Default display currency', c.defaultCurrency), row('Default cabin class', c.defaultCabin), row('Environment', c.environment),
            row('Maintenance mode', c.maintenanceMode ? <span className="text-amber-700">On</span> : 'Off')]}</dl>
            <p className="mt-3 text-[11px] text-haze-500">Change these with environment variables (DEFAULT_CURRENCY, MAINTENANCE_MODE, MAINTENANCE_MESSAGE) in Vercel and redeploy.</p></Card>
          <Card title="Integrations"><dl className="divide-y divide-white/[0.08]">{c.integrations.map((i) => row(i.name, i.configured === 'anonymous' ? 'Anonymous' : i.configured ? <span className="text-emerald-700">Configured</span> : <span className="text-rose-700">Not configured</span>))}{row('Tracking mode', c.trackingMode)}</dl>
            <p className="mt-3 text-[11px] text-haze-500">{c.secretsNote}</p></Card>
          <Card title="Search options"><dl className="divide-y divide-white/[0.08]">{[row('Trip types', c.searchOptions.tripTypes.join(', ')), row('Cabins', c.searchOptions.cabins.join(', ')), row('Passenger types', c.searchOptions.passengerTypes.join(', ')), row('Max passengers', c.searchOptions.maxPassengers)]}</dl></Card>
          <Card title="Monitoring preferences"><pre className="overflow-x-auto rounded-lg bg-night-800 p-3 text-xs text-haze-200">{JSON.stringify(c.monitoring, null, 2)}</pre></Card>
        </div>
      )}
    </div>
  );
}
