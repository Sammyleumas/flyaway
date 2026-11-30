import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { PriceAlert } from '../../../shared/alerts.ts';
import { AlertForm, type AlertPrefill } from '../../components/me/AlertForm';
import { Empty, fmtDate, Section } from '../../components/me/MeLayout';
import { money } from '../../components/fares/fareUtils';
import { alertSearchHref, runAlertChecks } from '../../lib/monitor';
import { deleteAlert, editAlertTarget, setAlertStatus, useAlerts, useUserPrefs } from '../../lib/userData';
import { longDate } from '../../lib/format';

const CHECK_LABEL: Record<string, string> = { ok: 'Checked', no_results: 'No flights returned', no_comparable: `No comparable fares (other currency/cabin/stops)`, error: 'Check failed' };
const amt = (n: number, c: string) => money({ amount: n, currency: c, status: null });

function AlertCard({ a }: { a: PriceAlert }) {
  const [editing, setEditing] = useState(false);
  const [target, setTarget] = useState(String(a.targetPrice));
  const [busy, setBusy] = useState(false);
  const c = a.criteria;
  const tone = { active: 'bg-aero-500/10 text-aero-600', triggered: 'bg-emerald-50 text-emerald-700', paused: 'bg-night-800 text-haze-400', expired: 'bg-night-800 text-haze-500' }[a.status];
  return (
    <li className="rounded-xl border border-white/[0.1] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-semibold text-white">{c.origin} → {c.destination} <span className={`ml-2 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${tone}`}>{a.status}</span></p>
          <p className="text-xs text-haze-400">{longDate(c.departureDate)}{c.returnDate ? ` – ${longDate(c.returnDate)}` : ' · one-way'} · {c.adults + c.children + c.infantsInSeat + c.infantsOnLap} pax · {c.cabinClass.replace('_', ' ')}{c.maxStops !== undefined ? ` · ≤${c.maxStops} stops` : ''}</p>
        </div>
        <div className="text-right text-sm">
          <p className="text-haze-400">Target <span className="font-bold text-white">{amt(a.targetPrice, c.currency)}</span></p>
          {a.lowestObserved && <p className="text-xs text-haze-400">Lowest seen {amt(a.lowestObserved.amount, a.lowestObserved.currency)}</p>}
        </div>
      </div>
      <p className="mt-2 text-[11px] text-haze-500">{a.lastCheckedAt ? `${CHECK_LABEL[a.lastCheckStatus ?? 'ok']}${a.lastCheckError ? ` (${a.lastCheckError})` : ''} · ${fmtDate(a.lastCheckedAt)}` : 'Not checked yet'}{a.triggeredAt ? ` · Target reached ${fmtDate(a.triggeredAt)}` : ''}</p>
      {editing ? (
        <form className="mt-3 flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); const t = Number(target); if (t > 0) { editAlertTarget(a.id, t); setEditing(false); } }}>
          <label className="sr-only" htmlFor={`t-${a.id}`}>New target</label>
          <input id={`t-${a.id}`} type="number" min={1} className="field !w-40 !py-1.5" value={target} onChange={(e) => setTarget(e.target.value)} />
          <span className="text-xs text-haze-400">{c.currency}</span>
          <button className="btn-primary !px-3 !py-1.5 text-xs">Save</button><button type="button" className="text-xs text-haze-400" onClick={() => setEditing(false)}>Cancel</button>
        </form>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          {a.status !== 'expired' && <button onClick={() => setEditing(true)} className="btn-ghost !px-3 !py-1.5">Edit target</button>}
          {(a.status === 'active' || a.status === 'triggered') && <button onClick={() => setAlertStatus(a.id, 'paused')} className="btn-ghost !px-3 !py-1.5">Pause</button>}
          {a.status === 'paused' && <button onClick={() => setAlertStatus(a.id, 'active')} className="btn-ghost !px-3 !py-1.5">Resume</button>}
          {a.status !== 'expired' && a.status !== 'paused' && <button disabled={busy} onClick={async () => { setBusy(true); await runAlertChecks({ force: true, onlyId: a.id }); setBusy(false); }} className="btn-ghost !px-3 !py-1.5">{busy ? 'Checking…' : 'Check now'}</button>}
          <Link to={alertSearchHref(a)} className="btn-ghost !px-3 !py-1.5">View fares</Link>
          <button onClick={() => deleteAlert(a.id)} className="ml-auto text-rose-600">Delete</button>
        </div>
      )}
    </li>
  );
}

export default function PriceAlerts() {
  const alerts = useAlerts();
  const prefs = useUserPrefs();
  const [params, setParams] = useSearchParams();
  const [msg, setMsg] = useState<string | null>(null);
  const prefill = useMemo<AlertPrefill | undefined>(() => {
    if (!params.get('new')) return undefined;
    const n = (k: string) => (params.get(k) ? Number(params.get(k)) : undefined);
    const observed = n('observed') && params.get('currency') ? { amount: n('observed')!, currency: params.get('currency')!, offerId: params.get('offer') ?? '' } : undefined;
    return { criteria: { origin: params.get('from') ?? '', destination: params.get('to') ?? '', departureDate: params.get('date') ?? '', returnDate: params.get('ret') || undefined,
      adults: n('pax') ?? 1, children: n('children') ?? 0, infantsInSeat: n('infSeat') ?? 0, infantsOnLap: n('infLap') ?? 0, cabinClass: (params.get('cabin') as never) ?? 'economy' }, observed };
  }, [params]);
  const [showForm, setShowForm] = useState(!!prefill);
  const groups: [string, PriceAlert[]][] = [['Active', alerts.filter((a) => a.status === 'active')], ['Triggered', alerts.filter((a) => a.status === 'triggered')], ['Paused', alerts.filter((a) => a.status === 'paused')], ['Expired', alerts.filter((a) => a.status === 'expired')]];
  return (
    <div className="space-y-5">
      <Section title="Create a price alert" action={!showForm && <button className="btn-primary !py-1.5 text-xs" onClick={() => setShowForm(true)}>New alert</button>}>
        {msg && <p role="status" className="mb-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{msg}</p>}
        {showForm ? <AlertForm key={params.toString()} prefill={prefill} defaultCurrency={prefs.currency} onDone={(m) => { setMsg(m); setShowForm(false); setParams({}, { replace: true }); }} /> : <Empty>Get notified when a comparable fare drops to your target. Fares are checked through Ignav every {prefs.alertCheckMinutes} minutes while FLYAWAY is open.</Empty>}
      </Section>
      {groups.map(([label, list]) => (label === 'Expired' && !list.length) ? null : (
        <Section key={label} title={`${label} alerts`} count={list.length}>
          {list.length === 0 ? <Empty>None.</Empty> : <ul className="space-y-3">{list.map((a) => <AlertCard key={a.id} a={a} />)}</ul>}
        </Section>
      ))}
      <p className="text-xs text-haze-500">Background monitoring when FLYAWAY is closed, across devices or by email needs a server-side alert store, which isn't configured. Alerts here are checked only in this browser while the app is open.</p>
    </div>
  );
}
