import { useEffect, useId, useRef, useState } from 'react';
import { findAirport, searchAirports, type Airport } from '../data/airports';

interface RemoteAirport { code: string; name: string | null; city: string | null; country: string | null }
/** Ignav airport search via /api/airports — used only when the bundled directory has few matches. */
function useRemoteAirports(q: string, enabled: boolean) {
  const [list, setList] = useState<RemoteAirport[]>([]);
  useEffect(() => {
    if (!enabled || q.trim().length < 3) { setList([]); return; }
    const ac = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/airports?q=${encodeURIComponent(q.trim())}`, { signal: ac.signal })
        .then((r) => (r.ok ? r.json() : { airports: [] }))
        .then((b: { airports?: RemoteAirport[] }) => setList(Array.isArray(b.airports) ? b.airports : []))
        .catch(() => setList([]));
    }, 300);
    return () => { clearTimeout(t); ac.abort(); };
  }, [q, enabled]);
  return list;
}

interface Props { label: string; value: string; onChange: (iata: string) => void; placeholder?: string; icon?: 'dep' | 'arr' }

export function AirportInput({ label, value, onChange, placeholder, icon = 'dep' }: Props) {
  const selected = findAirport(value);
  const [text, setText] = useState(selected ? `${selected.city} (${selected.iata})` : value);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const id = useId();
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const a = findAirport(value);
    setText(a ? `${a.city} (${a.iata})` : value);
  }, [value]);

  useEffect(() => {
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const local = open ? searchAirports(text) : [];
  const remote = useRemoteAirports(text, open && local.length < 3 && !/\(([A-Z]{3})\)$/.test(text));
  const results: Airport[] = [...local, ...remote.filter((r) => !local.some((l) => l.iata === r.code)).slice(0, 7 - local.length)
    .map((r) => findAirport(r.code) ?? { iata: r.code, icao: '', name: r.name ?? r.code, city: r.city ?? r.name ?? r.code, country: r.country ?? '', tz: '', lat: 0, lon: 0 })];
  const choose = (a: Airport) => { onChange(a.iata); setText(`${a.city} (${a.iata})`); setOpen(false); };

  return (
    <div ref={box} className="relative">
      <label htmlFor={id} className="label">{label}</label>
      <div className="relative">
        <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-haze-400" fill="currentColor" aria-hidden>
          {icon === 'dep'
            ? <path d="M2.5 19h19v2h-19zm19.57-9.36c-.21-.8-1.04-1.28-1.84-1.06L14.92 10 8 3.57l-1.93.51 4.14 7.17-4.97 1.33-1.97-1.54-1.45.39 2.59 4.49L21 11.49c.81-.23 1.28-1.05 1.07-1.85z" />
            : <path d="M2.5 19h19v2h-19zm7.18-5.73 4.35 1.16 5.31 1.42c.8.21 1.62-.26 1.84-1.06.21-.8-.26-1.62-1.06-1.84l-5.31-1.42-2.76-9.02L10.12 2v8.28L5.15 8.95l-.93-2.32-1.45-.39v5.17z" />}
        </svg>
        <input
          id={id}
          className="field pl-10"
          value={text}
          placeholder={placeholder ?? 'City or airport'}
          autoComplete="off"
          role="combobox"
          aria-expanded={results.length > 0}
          aria-controls={`${id}-list`}
          onFocus={(e) => { e.target.select(); setOpen(true); }}
          onChange={(e) => {
            const v = e.target.value; setText(v); setOpen(true); setActive(0);
            const exact = /^[A-Za-z]{3}$/.test(v.trim()) ? findAirport(v.trim()) : undefined;
            onChange(exact ? exact.iata : v.trim().toUpperCase());
          }}
          onKeyDown={(e) => {
            if (!results.length) return;
            if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, results.length - 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
            if (e.key === 'Enter') { e.preventDefault(); choose(results[active]); }
            if (e.key === 'Escape') setOpen(false);
          }}
        />
      </div>
      {results.length > 0 && (
        <ul id={`${id}-list`} role="listbox" className="absolute z-30 mt-2 w-full min-w-[280px] overflow-hidden rounded-xl border border-white/10 bg-night-800 shadow-2xl shadow-black/50 animate-rise">
          {results.map((a, i) => (
            <li key={a.iata} role="option" aria-selected={i === active}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => choose(a)} onMouseEnter={() => setActive(i)}
                className={`flex w-full items-center gap-3 px-4 py-3 text-left ${i === active ? 'bg-aero-500/15' : ''}`}>
                <span className="w-11 shrink-0 rounded-md bg-night-950 py-1 text-center font-mono text-xs font-medium text-cyan-300">{a.iata}</span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-white">{a.city}, {a.country}</span>
                  <span className="block truncate text-xs text-haze-400">{a.name}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
