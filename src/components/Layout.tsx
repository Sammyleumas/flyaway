import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import { Logo } from './Logo';
import { useAuth } from '../hooks/useAuth';

const NAV = [
  { to: '/flights', label: 'Flights' },
  { to: '/track', label: 'Tracker' },
  { to: '/airports', label: 'Airports' },
  { to: '/airlines', label: 'Airlines' },
];

export function Layout() {
  const { session, profile, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [loc.pathname]);

  const link = ({ isActive }: { isActive: boolean }) =>
    `rounded-lg px-3 py-2 text-sm font-medium transition ${isActive ? 'text-white bg-white/[0.06]' : 'text-haze-300 hover:text-white'}`;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-night-950/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          <Link to="/" aria-label="FLYAWAY home"><Logo /></Link>
          <nav className="hidden items-center gap-1 md:flex">
            {NAV.map((n) => <NavLink key={n.to} to={n.to} className={link}>{n.label}</NavLink>)}
          </nav>
          <div className="hidden items-center gap-2 md:flex">
            {session ? (
              <>
                {profile?.role === 'admin' && <NavLink to="/admin" className={link}>Admin</NavLink>}
                <NavLink to="/dashboard" className={link}>Dashboard</NavLink>
                <button onClick={signOut} className="btn-ghost !py-2">Sign out</button>
              </>
            ) : (
              <>
                <NavLink to="/login" className={link}>Sign in</NavLink>
                <Link to="/register" className="btn-primary !py-2">Create account</Link>
              </>
            )}
          </div>
          <button className="rounded-lg p-2 text-haze-200 md:hidden" onClick={() => setOpen(!open)} aria-label="Menu" aria-expanded={open}>
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8">
              {open ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
            </svg>
          </button>
        </div>
        {open && (
          <nav className="border-t border-white/[0.06] px-4 py-3 md:hidden">
            <div className="flex flex-col gap-1">
              {NAV.map((n) => <NavLink key={n.to} to={n.to} className={link}>{n.label}</NavLink>)}
              {session ? (
                <>
                  <NavLink to="/dashboard" className={link}>Dashboard</NavLink>
                  {profile?.role === 'admin' && <NavLink to="/admin" className={link}>Admin</NavLink>}
                  <button onClick={signOut} className="rounded-lg px-3 py-2 text-left text-sm text-haze-300">Sign out</button>
                </>
              ) : (
                <>
                  <NavLink to="/login" className={link}>Sign in</NavLink>
                  <NavLink to="/register" className={link}>Create account</NavLink>
                </>
              )}
            </div>
          </nav>
        )}
      </header>
      <main className="flex-1"><Outlet /></main>
      <footer className="border-t border-white/[0.06]">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-10 text-sm text-haze-400 sm:px-6 md:flex-row md:items-center md:justify-between">
          <Logo />
          <p className="max-w-xl text-xs leading-relaxed text-haze-500">
            Schedules and flight status from OAG. FLYAWAY does not sell tickets. Fares and live aircraft positions are separate data services and are shown only where a provider is connected.
          </p>
          <p className="text-xs">© {new Date().getFullYear()} FLYAWAY</p>
        </div>
      </footer>
    </div>
  );
}
