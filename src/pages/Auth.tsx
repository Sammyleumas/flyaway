import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { LogoMark } from '../components/Logo';
import { supabase, supabaseConfigured } from '../lib/supabase';

export default function Auth({ mode }: { mode: 'login' | 'register' }) {
  const nav = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    if (password.length < 8) return setMsg({ ok: false, text: 'Password must be at least 8 characters' });
    setBusy(true); setMsg(null);
    const res = mode === 'login'
      ? await supabase.auth.signInWithPassword({ email, password })
      : await supabase.auth.signUp({ email, password, options: { data: { display_name: name }, emailRedirectTo: `${location.origin}/dashboard` } });
    setBusy(false);
    if (res.error) return setMsg({ ok: false, text: res.error.message });
    if (mode === 'register' && !res.data.session) return setMsg({ ok: true, text: 'Check your inbox to confirm your email address.' });
    nav('/dashboard');
  };

  return (
    <div className="mx-auto grid min-h-[calc(100vh-4rem)] max-w-md place-items-center px-4 py-12">
      <div className="w-full">
        <div className="mb-8 text-center">
          <LogoMark className="mx-auto h-12 w-12" />
          <h1 className="mt-5 text-2xl font-extrabold text-white">{mode === 'login' ? 'Welcome back to FLYAWAY' : 'Create your FLYAWAY account'}</h1>
          <p className="mt-2 text-sm text-haze-400">{mode === 'login' ? 'Sign in to see saved flights and alerts.' : 'Save flights, keep your search history and set alerts.'}</p>
        </div>
        {!supabaseConfigured && <p className="mb-4 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-200">Accounts are unavailable: Supabase is not configured for this deployment.</p>}
        <form onSubmit={submit} className="card space-y-4 p-6">
          {mode === 'register' && <div><label className="label" htmlFor="n">Name</label><input id="n" className="field" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></div>}
          <div><label className="label" htmlFor="e">Email</label><input id="e" type="email" required className="field" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></div>
          <div><label className="label" htmlFor="p">Password</label><input id="p" type="password" required minLength={8} className="field" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></div>
          {msg && <p role="alert" className={`text-sm ${msg.ok ? 'text-emerald-300' : 'text-rose-300'}`}>{msg.text}</p>}
          <button className="btn-primary w-full" disabled={busy || !supabaseConfigured}>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}</button>
        </form>
        <p className="mt-6 text-center text-sm text-haze-400">
          {mode === 'login' ? <>New to FLYAWAY? <Link className="font-semibold text-aero-300" to="/register">Create an account</Link></> : <>Already have an account? <Link className="font-semibold text-aero-300" to="/login">Sign in</Link></>}
        </p>
      </div>
    </div>
  );
}
