import { mapStatus, STATUS_TONE, type FlightStatus, type StatusTone } from '../../shared/status.ts';

const TONE: Record<StatusTone, string> = {
  ok: 'bg-emerald-400/10 text-emerald-300 ring-emerald-400/30',
  warn: 'bg-amber-400/10 text-amber-300 ring-amber-400/30',
  bad: 'bg-rose-400/10 text-rose-300 ring-rose-400/30',
  neutral: 'bg-aero-500/10 text-aero-300 ring-aero-500/30',
  muted: 'bg-white/5 text-haze-400 ring-white/10',
};

/** Reusable status pill. Accepts a mapped FlightStatus or raw provider text. Renders nothing when the provider sent no status, unless `showUnknown`. */
export function FlightStatusBadge({ status, raw, showUnknown = false, size = 'sm' }: { status?: FlightStatus; raw?: string; showUnknown?: boolean; size?: 'sm' | 'md' }) {
  const s = status ?? mapStatus(raw);
  if (s.source === 'none' && !showUnknown) return null;
  const label = s.source === 'none' ? 'Status not provided' : s.label;
  const title = s.raw ? `Provider status: “${s.raw}”${s.provider ? ` (${s.provider})` : ''}` : 'No status supplied by the data provider';
  return (
    <span title={title} className={`inline-flex items-center gap-1.5 rounded-full font-semibold ring-1 ${TONE[STATUS_TONE[s.status]]} ${size === 'md' ? 'px-3 py-1.5 text-xs' : 'px-2.5 py-1 text-[11px]'}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />
      <span>{label}</span>
      {s.status === 'UNKNOWN' && s.raw && <span className="font-normal opacity-80">· {s.raw}</span>}
    </span>
  );
}
