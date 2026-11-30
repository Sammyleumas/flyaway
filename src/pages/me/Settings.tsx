import { useState } from 'react';
import { AirportInput } from '../../components/AirportInput';
import { CABINS } from '../../components/SearchForm';
import { CURRENCIES } from '../../components/me/AlertForm';
import { Section } from '../../components/me/MeLayout';
import { browserPermission, requestBrowserPermission, type BrowserPermission } from '../../lib/monitor';
import { clearAllUserData, exportUserData, saveUserPrefs, storageAvailable, useUserPrefs, type UserPrefs } from '../../lib/userData';

function Toggle({ label, hint, checked, onChange, disabled }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className={`flex items-start justify-between gap-4 py-3 ${disabled ? 'opacity-60' : ''}`}>
      <span><span className="block text-sm font-semibold text-white">{label}</span>{hint && <span className="block text-xs text-haze-400">{hint}</span>}</span>
      <input type="checkbox" role="switch" className="mt-1 h-5 w-9 shrink-0 cursor-pointer appearance-none rounded-full bg-haze-500/40 transition before:block before:h-4 before:w-4 before:translate-x-0.5 before:translate-y-0.5 before:rounded-full before:bg-snow before:shadow before:transition checked:bg-aero-500 checked:before:translate-x-[18px] disabled:cursor-not-allowed"
        checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

export default function Settings() {
  const prefs = useUserPrefs();
  const [perm, setPerm] = useState<BrowserPermission>(browserPermission());
  const [msg, setMsg] = useState<string | null>(null);
  const update = (p: Partial<UserPrefs>) => saveUserPrefs({ ...prefs, ...p });
  const setNotify = (k: keyof UserPrefs['notify'], v: boolean) => update({ notify: { ...prefs.notify, [k]: v } });
  const enableBrowser = async (v: boolean) => {
    if (!v) return setNotify('browser', false);
    const p = perm === 'granted' ? 'granted' : await requestBrowserPermission(); // asked only on this explicit action
    setPerm(p);
    if (p === 'granted') setNotify('browser', true);
    else setMsg(p === 'denied' ? 'Browser notifications are blocked. You can allow them in your browser\'s site settings; in-app notifications still work.' : p === 'unsupported' ? 'This browser does not support notifications.' : 'Permission was not granted.');
  };
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Section title="Travel preferences">
        <div className="space-y-4">
          <div><label className="label" htmlFor="pc">Preferred display currency</label>
            <select id="pc" className="field" value={prefs.currency} onChange={(e) => update({ currency: e.target.value })}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select>
            <p className="mt-1.5 text-[11px] text-haze-500">Used as the default for new price alerts. Fares are always shown in the currency Ignav returns — FLYAWAY doesn't convert prices because no verified exchange-rate provider is configured.</p></div>
          <div><label className="label" htmlFor="cab">Preferred cabin class</label>
            <select id="cab" className="field" value={prefs.cabin} onChange={(e) => update({ cabin: e.target.value })}>{CABINS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
          <AirportInput label="Preferred departure airport" value={prefs.homeAirport} onChange={(x) => update({ homeAirport: /^[A-Z]{3}$/.test(x) ? x : '' })} />
          <div><label className="label" htmlFor="ci">Price alert check interval</label>
            <select id="ci" className="field" value={prefs.alertCheckMinutes} onChange={(e) => update({ alertCheckMinutes: Number(e.target.value) })}>
              {[30, 60, 180, 360, 720].map((m) => <option key={m} value={m}>Every {m < 60 ? `${m} minutes` : `${m / 60} hour${m > 60 ? 's' : ''}`}</option>)}
            </select><p className="mt-1.5 text-[11px] text-haze-500">Each check is one Ignav request per alert. Checks only run while FLYAWAY is open.</p></div>
        </div>
      </Section>
      <Section title="Notifications">
        <div className="divide-y divide-white/[0.08]">
          <Toggle label="Price alerts" hint="Target reached and price drops" checked={prefs.notify.priceAlerts} onChange={(v) => setNotify('priceAlerts', v)} />
          <Toggle label="Saved flight updates" hint="When a re-checked saved fare changes price" checked={prefs.notify.savedFlights} onChange={(v) => setNotify('savedFlights', v)} />
          <Toggle label="Departure reminders" checked={prefs.notify.reminders} onChange={(v) => setNotify('reminders', v)} />
          <Toggle label="Browser notifications" hint={perm === 'denied' ? 'Blocked in browser settings' : perm === 'unsupported' ? 'Not supported by this browser' : 'Pop-up notifications while FLYAWAY is open'} checked={prefs.notify.browser && perm === 'granted'} onChange={enableBrowser} disabled={perm === 'unsupported'} />
          <Toggle label="Email notifications" hint="Requires an account and an email delivery provider — not configured" checked={false} onChange={() => {}} disabled />
        </div>
        {msg && <p role="alert" className="mt-2 text-xs text-amber-800">{msg}</p>}
        <p className="mt-3 text-[11px] text-haze-500">Flight status updates aren't sent automatically: they need background monitoring, which isn't configured. Use “Refresh status” on a flight's page.</p>
      </Section>
      <Section title="Privacy & data">
        <p className="text-sm text-haze-300">FLYAWAY stores your saved flights, searches, alerts, notifications, reminders and preferences only in this browser{storageAvailable() ? '' : ' (currently unavailable — data lasts for this tab only)'}. Nothing is sent to a FLYAWAY account, and no passwords, payment details or API keys are stored.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button className="btn-ghost !py-2 text-xs" onClick={() => { const b = new Blob([exportUserData()], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'flyaway-data.json'; a.click(); URL.revokeObjectURL(a.href); }}>Download my data</button>
          <button className="btn-ghost !py-2 text-xs !text-rose-600" onClick={() => { if (confirm('Delete all saved flights, searches, alerts, notifications, reminders and preferences from this browser?')) { clearAllUserData(); setMsg('All saved data was cleared.'); } }}>Clear all saved data</button>
        </div>
      </Section>
    </div>
  );
}
