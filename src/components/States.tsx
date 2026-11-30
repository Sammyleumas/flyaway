import type { ReactNode } from 'react';
import type { StatusTone } from '../lib/format';
import { statusTone } from '../lib/format';

export function StatusBadge({ status }: { status?: string }) {
  if (!status) return null;
  const tone: Record<StatusTone, string> = {
    ok: 'bg-emerald-400/10 text-emerald-300 ring-emerald-400/30',
    warn: 'bg-amber-400/10 text-amber-300 ring-amber-400/30',
    bad: 'bg-rose-400/10 text-rose-300 ring-rose-400/30',
    neutral: 'bg-aero-500/10 text-aero-300 ring-aero-500/30',
  };
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ${tone[statusTone(status)]}`}>
    <span className="h-1.5 w-1.5 rounded-full bg-current" />{status}
  </span>;
}

export function Panel({ icon, title, children, action }: { icon: 'empty' | 'error' | 'lock' | 'info'; title: string; children?: ReactNode; action?: ReactNode }) {
  const color = icon === 'error' ? 'text-rose-300 bg-rose-400/10' : icon === 'lock' ? 'text-amber-300 bg-amber-400/10' : 'text-cyan-300 bg-cyan-400/10';
  return (
    <div className="card mx-auto max-w-xl px-6 py-12 text-center animate-rise">
      <div className={`mx-auto mb-5 grid h-12 w-12 place-items-center rounded-2xl ${color}`}>
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8">
          {icon === 'error' && <path d="M12 8v5m0 3h.01M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />}
          {icon === 'empty' && <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4M8 11h6" /></>}
          {icon === 'lock' && <><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>}
          {icon === 'info' && <><circle cx="12" cy="12" r="9" /><path d="M12 11v6m0-9h.01" /></>}
        </svg>
      </div>
      <h3 className="text-lg font-bold text-white">{title}</h3>
      {children && <div className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-haze-400">{children}</div>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function FlightSkeleton() {
  return (
    <div className="card p-5" aria-hidden>
      <div className="flex items-center gap-4">
        <div className="skeleton h-10 w-10 !rounded-xl" />
        <div className="flex-1 space-y-2"><div className="skeleton h-3 w-32" /><div className="skeleton h-3 w-20" /></div>
        <div className="skeleton h-6 w-20 !rounded-full" />
      </div>
      <div className="mt-5 grid grid-cols-[1fr_2fr_1fr] items-center gap-4">
        <div className="skeleton h-7 w-16" /><div className="skeleton h-px w-full" /><div className="skeleton ml-auto h-7 w-16" />
      </div>
    </div>
  );
}

export function PageHeader({ eyebrow, title, children }: { eyebrow: string; title: ReactNode; children?: ReactNode }) {
  return (
    <div className="relative overflow-hidden border-b border-white/[0.06]">
      <div className="grid-bg absolute inset-0 [mask-image:linear-gradient(to_bottom,black,transparent)]" />
      <div className="relative mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14">
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">{title}</h1>
        {children && <div className="mt-3 max-w-2xl text-haze-300">{children}</div>}
      </div>
    </div>
  );
}
