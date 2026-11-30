// Minimal, dependency-free SVG charts. They render only the values they are given (no smoothing or padding).
const AERO = '#1F6FEB', ROSE = '#E5484D', GRID = 'rgb(var(--fg) / .08)', MUTED = 'rgb(var(--fg-4))';

export function BarSeries({ data, height = 180, label }: { data: { x: string; a: number; b?: number }[]; height?: number; label: string }) {
  const max = Math.max(1, ...data.map((d) => d.a + (d.b ?? 0)));
  const w = 100 / Math.max(1, data.length);
  return (
    <figure aria-label={label}>
      <svg viewBox={`0 0 100 ${height / 3}`} preserveAspectRatio="none" className="w-full" style={{ height }} role="img">
        {[0.25, 0.5, 0.75].map((f) => <line key={f} x1="0" x2="100" y1={(height / 3) * f} y2={(height / 3) * f} stroke={GRID} strokeWidth="0.2" />)}
        {data.map((d, i) => {
          const H = height / 3, ha = (d.a / max) * H, hb = ((d.b ?? 0) / max) * H;
          return (<g key={d.x}><title>{`${d.x}: ${d.a}${d.b != null ? ` ok, ${d.b} failed` : ''}`}</title>
            <rect x={i * w + w * 0.15} width={w * 0.7} y={H - ha - hb} height={ha} fill={AERO} rx="0.4" />
            {hb > 0 && <rect x={i * w + w * 0.15} width={w * 0.7} y={H - hb} height={hb} fill={ROSE} rx="0.4" />}</g>);
        })}
      </svg>
      <div className="mt-1 flex justify-between text-[10px] text-haze-500"><span>{data[0]?.x}</span><span>{data.at(-1)?.x}</span></div>
    </figure>
  );
}

export function LineSeries({ data, height = 160, label, unit = '' }: { data: { x: string; y: number | null }[]; height?: number; label: string; unit?: string }) {
  const pts = data.map((d, i) => ({ ...d, i })).filter((d) => d.y != null) as { x: string; y: number; i: number }[];
  if (!pts.length) return <p className="py-8 text-center text-sm text-haze-500">Data not available</p>;
  const max = Math.max(...pts.map((p) => p.y)) * 1.15 || 1, H = 60, n = Math.max(1, data.length - 1);
  const X = (i: number) => (data.length === 1 ? 50 : (i / n) * 100), Y = (v: number) => H - (v / max) * H;
  return (
    <figure aria-label={label}>
      <svg viewBox={`0 0 100 ${H}`} preserveAspectRatio="none" className="w-full" style={{ height }} role="img">
        {[0.25, 0.5, 0.75].map((f) => <line key={f} x1="0" x2="100" y1={H * f} y2={H * f} stroke={GRID} strokeWidth="0.2" />)}
        <polyline fill="none" stroke={AERO} strokeWidth="0.8" vectorEffect="non-scaling-stroke" points={pts.map((p) => `${X(p.i)},${Y(p.y)}`).join(' ')} style={{ strokeWidth: 2 }} />
        {pts.map((p) => <circle key={p.i} cx={X(p.i)} cy={Y(p.y)} r="0.9" fill={AERO}><title>{`${p.x}: ${p.y}${unit}`}</title></circle>)}
      </svg>
      <div className="mt-1 flex justify-between text-[10px] text-haze-500"><span>{data[0]?.x}</span><span>max {Math.round(Math.max(...pts.map((p) => p.y)))}{unit}</span><span>{data.at(-1)?.x}</span></div>
    </figure>
  );
}

export function Donut({ parts, label }: { parts: { name: string; value: number; color: string }[]; label: string }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  if (!total) return <p className="py-8 text-center text-sm text-haze-500">Data not available</p>;
  let acc = 0; const R = 15.9155;
  return (
    <figure aria-label={label} className="flex items-center gap-5">
      <svg viewBox="0 0 42 42" className="h-28 w-28 -rotate-90" role="img">
        <circle cx="21" cy="21" r={R} fill="none" stroke={GRID} strokeWidth="5" />
        {parts.filter((p) => p.value).map((p) => { const d = (p.value / total) * 100; const el = <circle key={p.name} cx="21" cy="21" r={R} fill="none" stroke={p.color} strokeWidth="5" strokeDasharray={`${d} ${100 - d}`} strokeDashoffset={-acc}><title>{`${p.name}: ${p.value}`}</title></circle>; acc += d; return el; })}
      </svg>
      <ul className="space-y-1 text-xs">{parts.map((p) => <li key={p.name} className="flex items-center gap-2 text-haze-300"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} />{p.name} <span className="font-semibold text-white">{p.value}</span> <span className="text-haze-500">({Math.round((p.value / total) * 100)}%)</span></li>)}</ul>
    </figure>
  );
}

export function TopList({ items, empty = 'Data not available' }: { items: { key: string; count: number }[]; empty?: string }) {
  if (!items.length) return <p className="text-sm text-haze-500">{empty}</p>;
  const max = items[0].count;
  return <ul className="space-y-2">{items.map((i) => (
    <li key={i.key} className="text-sm"><div className="flex justify-between"><span className="font-medium text-white">{i.key}</span><span className="font-mono text-haze-300">{i.count}</span></div>
      <div className="mt-1 h-1.5 rounded bg-night-800"><div className="h-full rounded bg-aero-500" style={{ width: `${(i.count / max) * 100}%` }} /></div></li>))}</ul>;
}
export { MUTED };
