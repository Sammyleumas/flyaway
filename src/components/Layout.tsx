import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import { Logo } from './Logo';

const NAV = [
  { to: '/flights', label: 'Search Flights' },
  { to: '/live', label: 'Live Tracking' },
  { to: '/track', label: 'Flight Status' },
  { to: '/airports', label: 'Airports' },
  { to: '/airlines', label: 'Airlines' },
];

export function Layout() {
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [loc.pathname]);

  const link = ({ isActive }: { isActive: boolean }) =>
    `rounded-lg px-3 py-2 text-sm font-medium transition ${isActive ? 'text-white bg-white/[0.1]' : 'text-haze-200 hover:text-white'}`;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="theme-dark sticky top-0 z-40 border-b border-white/[0.06] bg-navy-900 text-haze-100">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          <Link to="/" aria-label="FLYAWAY home"><Logo /></Link>
          <nav className="hidden items-center gap-1 md:flex">
            {NAV.map((n) => <NavLink key={n.to} to={n.to} className={link}>{n.label}</NavLink>)}
          </nav>
          <div className="hidden items-center gap-1 md:flex">
            <NavLink to="/saved" className={link} title="Saved flights on this device">My Trips</NavLink>
            <Link to="/saved" aria-label="My trips" className="ml-1 grid h-9 w-9 place-items-center rounded-full border border-white/20 text-haze-200 hover:border-white/50 hover:text-white">
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>
            </Link>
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
              <NavLink to="/saved" className={link}>My Trips</NavLink>
            </div>
          </nav>
        )}
      </header>
      <main className="flex-1"><Outlet /></main>
      {!loc.pathname.startsWith('/live') && <footer className="theme-dark border-t border-white/[0.06] bg-navy-950 text-haze-200">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-10 text-sm text-haze-400 sm:px-6 md:flex-row md:items-center md:justify-between">
          <Logo />
          <p className="max-w-xl text-xs leading-relaxed text-haze-500">
            Schedules and flight status from OAG. Aircraft positions from the configured tracking provider (OpenSky Network by default). FLYAWAY does not sell tickets; fares are not yet available.
          </p>
          <p className="text-xs">© {new Date().getFullYear()} FLYAWAY</p>
        </div>
      </footer>}
    </div>
  );
}
