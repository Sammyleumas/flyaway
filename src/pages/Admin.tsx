import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { PageHeader } from '../components/States';

interface Log { id: number; endpoint: string; status_code: number | null; latency_ms: number | null; error_code: string | null; created_at: string; query: Record<string, unknown> | null }

export default function Admin() {
  const [logs, setLogs] = useState<Log[]>([]);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    supabase?.from('api_usage_logs').select('*').gte('created_at', new Date(Date.now() - 14 * 864e5).toISOString()).order('created_at', { ascending: false }).limit(1000)
      .then(({ data, error }) => { if (error) setErr(error.message); setLogs((data as Log[]) ?? []); });
  }, []);

  const stats = useMemo(() => {
    const errors = logs.filter((l) => l.error_code).length;
    const lat = logs.map((l) => l.latency_ms).filter((x): x is number => x != null).sort((a, b) => a - b);
    const days = new Map<string, { ok: number; err: number }>();
    for (let i = 13; i >= 0; i--) days.set(new Date(Date.now() - i * 864e5).toISOString().slice(0, 10), { ok: 0, err: 0 });
    for (const l of logs) { const d = days.get(l.created_at.slice(0, 10)); if (!d) continue; if (l.error_code) d.err++; else d.ok++; }
    return { total: logs.length, errors, p50: lat[Math.floor(lat.length / 2)], p95: lat[Math.floor(lat.length * 0.95)], days: [...days.entries()] };
  }, [logs]);
  const max = Math.max(1, ...stats.days.map(([, d]) => d.ok + d.err));

  return (
    <>
      <PageHeader eyebrow="Admin" title="Platform operations">OAG API usage over the last 14 days.</PageHeader>
      <div className="mx-auto max-w-7xl space-y-4 px-4 py-10 sm:px-6">
        {err && <p className="text-sm text-rose-300">{err}</p>}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[['Requests', stats.total], ['Errors', stats.errors], ['Error rate', stats.total ? `${((stats.errors / stats.total) * 100).toFixed(1)}%` : '—'], ['Latency p50 / p95', stats.p50 != null ? `${stats.p50} / ${stats.p95} ms` : '—']].map(([k, v]) => (
            <div key={k as string} className="card p-5"><p className="label">{k}</p><p className="font-mono text-2xl text-white">{v}</p></div>
          ))}
        </div>
        <div className="card p-6">
          <div className="flex items-center justify-between"><p className="label !mb-0">Requests per day</p>
            <div className="flex gap-4 text-[11px] text-haze-400"><span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm bg-aero-500" />Success</span><span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm bg-rose-400" />Error</span></div></div>
          <div className="mt-6 flex h-44 items-end gap-1.5">
            {stats.days.map(([day, d]) => (
              <div key={day} className="group flex h-full flex-1 flex-col justify-end" title={`${day}: ${d.ok} ok, ${d.err} errors`}>
                <div className="rounded-t-sm bg-rose-400/90" style={{ height: `${(d.err / max) * 100}%` }} />
                <div className="bg-aero-500 transition group-hover:bg-aero-400" style={{ height: `${(d.ok / max) * 100}%` }} />
                <span className="mt-2 text-center font-mono text-[9px] text-haze-500">{day.slice(8)}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="text-[11px] uppercase tracking-wider text-haze-500"><tr>{['Time', 'Endpoint', 'Query', 'HTTP', 'Latency', 'Error'].map((h) => <th key={h} className="px-5 py-3 font-semibold">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-white/[0.05]">
              {logs.slice(0, 50).map((l) => (
                <tr key={l.id}>
                  <td className="px-5 py-2.5 text-haze-400">{new Date(l.created_at).toLocaleString()}</td>
                  <td className="px-5 py-2.5 font-mono text-xs text-white">{l.endpoint}</td>
                  <td className="px-5 py-2.5 font-mono text-xs text-haze-300">{l.query ? [l.query.from, l.query.to, l.query.carrier, l.query.flightNumber, l.query.date].filter(Boolean).join(' ') : ''}</td>
                  <td className="px-5 py-2.5 font-mono">{l.status_code ?? '—'}</td>
                  <td className="px-5 py-2.5 font-mono">{l.latency_ms != null ? `${l.latency_ms} ms` : '—'}</td>
                  <td className="px-5 py-2.5 text-xs text-rose-300">{l.error_code ?? ''}</td>
                </tr>
              ))}
              {logs.length === 0 && <tr><td colSpan={6} className="px-5 py-10 text-center text-haze-500">No API calls recorded yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
