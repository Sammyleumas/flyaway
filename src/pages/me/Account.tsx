import { useState } from 'react';
import { Link } from 'react-router-dom';
import { GuestBadge, Section } from '../../components/me/MeLayout';
import { CABINS } from '../../components/SearchForm';
import { findAirport } from '../../data/airports';
import { saveUserPrefs, useUserPrefs } from '../../lib/userData';

const AUTH_NOTE = 'FLYAWAY accounts need an identity provider (for example Clerk or Auth0) to be connected. None is configured yet, so sign-up and sign-in are unavailable — FLYAWAY never fakes logins or stores passwords in your browser.';

function DisabledAuthForm({ mode }: { mode: 'signup' | 'login' | 'forgot' }) {
  const title = { signup: 'Create an account', login: 'Sign in', forgot: 'Reset your password' }[mode];
  return (
    <form className="space-y-3" aria-disabled onSubmit={(e) => e.preventDefault()}>
      <h3 className="font-bold text-white">{title}</h3>
      {mode === 'signup' && <input disabled className="field" placeholder="Full name" aria-label="Full name" />}
      <input disabled className="field" type="email" placeholder="Email address" aria-label="Email" />
      {mode !== 'forgot' && <input disabled className="field" type="password" placeholder="Password" aria-label="Password" />}
      <button disabled className="btn-primary w-full">{mode === 'forgot' ? 'Send reset link' : title}</button>
    </form>
  );
}

export default function Account() {
  const prefs = useUserPrefs();
  const [tab, setTab] = useState<'signup' | 'login' | 'forgot'>('login');
  const [name, setName] = useState(prefs.displayName);
  const home = findAirport(prefs.homeAirport);
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
      <Section title="Profile">
        <div className="flex items-center gap-4">
          <div className="grid h-16 w-16 place-items-center rounded-full bg-navy-900 text-2xl font-bold text-snow" aria-hidden>{(prefs.displayName || 'G').slice(0, 1).toUpperCase()}</div>
          <div><p className="text-lg font-bold text-white">{prefs.displayName || 'Guest traveller'}</p><GuestBadge /></div>
        </div>
        <dl className="mt-5 divide-y divide-white/[0.08] text-sm">
          {[
            ['Profile photo', 'Available with an account'], ['Email address', 'Available with an account'], ['Account created', 'Not applicable (guest)'],
            ['Preferred currency', prefs.currency], ['Preferred cabin', CABINS.find(([k]) => k === prefs.cabin)?.[1] ?? prefs.cabin],
            ['Preferred departure airport', home ? `${home.city} (${home.iata})` : 'Not set'],
            ['Notifications', [prefs.notify.priceAlerts && 'price alerts', prefs.notify.reminders && 'reminders', prefs.notify.savedFlights && 'saved flights', prefs.notify.browser && 'browser'].filter(Boolean).join(', ') || 'off'],
          ].map(([k, v]) => <div key={k} className="flex justify-between gap-3 py-2.5"><dt className="text-haze-400">{k}</dt><dd className="text-right text-white">{v}</dd></div>)}
        </dl>
        <form className="mt-5 flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); saveUserPrefs({ ...prefs, displayName: name.trim().slice(0, 40) }); }}>
          <div className="flex-1"><label className="label" htmlFor="dn">Display name (optional, this device only)</label><input id="dn" className="field" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /></div>
          <button className="btn-ghost !py-3">Save</button>
        </form>
        <p className="mt-3 text-xs text-haze-500">Change currency, cabin, airport and notifications in <Link to="/me/settings" className="text-aero-600">Settings</Link>.</p>
      </Section>
      <Section title="Account">
        <div role="tablist" className="mb-4 flex gap-1 text-xs font-semibold">
          {(['login', 'signup', 'forgot'] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`rounded-full px-3 py-1.5 ${tab === t ? 'bg-navy-900 text-snow' : 'text-haze-400'}`}>{{ login: 'Log in', signup: 'Sign up', forgot: 'Forgot password' }[t]}</button>)}
        </div>
        <DisabledAuthForm mode={tab} />
        <p className="mt-4 rounded-lg bg-night-800 px-3 py-2.5 text-xs text-haze-300">{AUTH_NOTE}</p>
      </Section>
    </div>
  );
}
