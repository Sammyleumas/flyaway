import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  classifyFreshness, FRESHNESS_LABEL, mToFt, msToFpm, msToKmh, msToKt,
  type AircraftPosition, type BBox, type FlightTrackResponse, type ProviderInfo, type TrackPoint,
} from '../../shared/tracking.ts';
import { FlightMap, type MapAirport } from '../components/map/FlightMap';
import { findAirport } from '../data/airports';
import { FlyawayApiError } from '../lib/api';
import { browserPollerDeps, createPoller, trackingPollMs } from '../lib/poller';
import { fetchAircraft, fetchFlightTrack, fetchTrack } from '../lib/trackingApi';

const NA = 'Not available';
const fmtTime = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : NA);
const ago = (s: number | null) => (s == null ? '' : s < 60 ? `${s}s ago` : s < 3600 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`);
const errMsg = (e: unknown) => (e instanceof FlyawayApiError ? e.info.error : "We couldn't connect to the aircraft tracking service.");

function Row({ k, v, hint }: { k: string; v: ReactNode | null | undefined; hint?: string }) {
  const missing = v === null || v === undefined || v === '';
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line py-2 text-sm last:border-0">
      <dt className="text-ink-500">{k}</dt>
      <dd className={`text-right ${missing ? 'text-ink-400' : 'font-medium text-ink-900'}`} title={hint}>{missing ? NA : v}</dd>
    </div>
  );
}

function FreshnessChip({ iso, now }: { iso: string | null; now: number }) {
  const { freshness, ageSeconds } = classifyFreshness(iso, now);
  const tone = { live: 'bg-emerald-50 text-emerald-700 ring-emerald-200', recent: 'bg-sky-50 text-sky-700 ring-sky-200', stale: 'bg-amber-50 text-amber-800 ring-amber-200', unknown: 'bg-slate-100 text-slate-600 ring-slate-200' }[freshness];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ${tone}`}>
      <span className={`h-1.5 w-1.5 rounded-full bg-current ${freshness === 'live' ? 'animate-pulse' : ''}`} />
      {FRESHNESS_LABEL[freshness]}{ageSeconds != null && freshness !== 'live' ? ` · ${ago(ageSeconds)}` : ''}
    </span>
  );
}

function AircraftPanel({ a, now, airline, routeAirports, track, onClose, onTrack, trackState }: {
  a: AircraftPosition; now: number; airline: FlightTrackResponse['airline'] | null; routeAirports: MapAirport[];
  track: TrackPoint[]; trackState: 'idle' | 'loading' | 'error' | 'unavailable'; onClose: () => void; onTrack: () => void;
}) {
  const o = routeAirports.find((x) => x.role === 'origin'), d = routeAirports.find((x) => x.role === 'destination');
  return (
    <aside className="flex max-h-full flex-col overflow-hidden rounded-t-3xl bg-snow shadow-2xl shadow-navy-900/30 ring-1 ring-line sm:rounded-2xl" aria-label="Aircraft details">
      <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-slate-300 sm:hidden" aria-hidden />
      <div className="flex items-start gap-3 border-b border-line p-4">
        <div className="min-w-0 flex-1">
          <p className="font-mono text-xl font-semibold text-ink-900">{a.callsign ?? a.icao24?.toUpperCase() ?? 'Unknown'}</p>
          <p className="text-xs text-ink-500">{airline ? `${airline.name} · matched by callsign` : 'Airline not verified from callsign'}</p>
        </div>
        <FreshnessChip iso={a.lastUpdated} now={now} />
        <button onClick={onClose} className="-mr-1 rounded-lg p-1 text-ink-400 hover:bg-slate-100 hover:text-ink-900" aria-label="Close aircraft details">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      </div>
      <dl className="overflow-y-auto px-4 py-2">
        <Row k="Callsign" v={a.callsign} />
        <Row k="Flight number" v={airline ? `${airline.iata} (searched)` : null} hint="Shown only when you searched by flight number" />
        <Row k="Registration" v={a.registration} />
        <Row k="ICAO24 address" v={a.icao24?.toUpperCase()} />
        <Row k="Aircraft model" v={a.typeCode} />
        <Row k="Country of registration" v={a.originCountry} />
        <Row k="Latitude" v={`${a.latitude.toFixed(4)}°`} />
        <Row k="Longitude" v={`${a.longitude.toFixed(4)}°`} />
        <Row k="Altitude (baro)" v={a.altitudeMeters != null ? `${mToFt(a.altitudeMeters).toLocaleString()} ft · ${Math.round(a.altitudeMeters).toLocaleString()} m` : null} />
        <Row k="Ground speed" v={a.groundSpeedMetersPerSecond != null ? `${msToKt(a.groundSpeedMetersPerSecond)} kt · ${msToKmh(a.groundSpeedMetersPerSecond)} km/h` : null} />
        <Row k="Heading (track)" v={a.headingDegrees != null ? `${Math.round(a.headingDegrees)}°` : null} />
        <Row k="Vertical rate" v={a.verticalRateMetersPerSecond != null ? `${msToFpm(a.verticalRateMetersPerSecond) > 0 ? '+' : ''}${msToFpm(a.verticalRateMetersPerSecond).toLocaleString()} ft/min` : null} />
        <Row k="On ground" v={a.onGround == null ? null : a.onGround ? 'Yes' : 'No'} />
        <Row k="Squawk" v={a.squawk} />
        <Row k="Origin airport" v={o ? `${o.iata} (scheduled, OAG)` : null} hint="Shown only when linked from a scheduled flight" />
        <Row k="Destination airport" v={d ? `${d.iata} (scheduled, OAG)` : null} />
        <Row k="Position time" v={a.lastUpdated ? `${fmtTime(a.lastUpdated)} · ${ago(classifyFreshness(a.lastUpdated, now).ageSeconds)}` : null} />
        <Row k="Data source" v={a.provider} />
      </dl>
      {a.icao24 && (
        <div className="border-t border-line p-3">
          <button onClick={onTrack} disabled={trackState === 'loading'} className="btn-ghost w-full !py-2 text-xs">
            {trackState === 'loading' ? 'Loading flown path…' : track.length ? `Flown path shown (${track.length} points)` : 'Show flown path (provider history)'}
          </button>
          {trackState === 'unavailable' && <p className="mt-1.5 text-center text-[11px] text-ink-500">Flight path history is not available for this aircraft.</p>}
          {trackState === 'error' && <p className="mt-1.5 text-center text-[11px] text-rose-600">Could not load the flown path.</p>}
        </div>
      )}
    </aside>
  );
}

export default function LiveTracking() {
  const [params, setParams] = useSearchParams();
  const [aircraft, setAircraft] = useState<AircraftPosition[]>([]);
  const [provider, setProvider] = useState<ProviderInfo | null>(null);
  const [lastSuccess, setLastSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pinned, setPinned] = useState<AircraftPosition | null>(null); // last known position of the selection
  const [query, setQuery] = useState(params.get('flight') ?? '');
  const [search, setSearch] = useState<{ state: 'idle' | 'loading' | 'done' | 'error'; result?: FlightTrackResponse; error?: string }>({ state: 'idle' });
  const [focus, setFocus] = useState<{ lat: number; lon: number; zoom?: number } | null>(null);
  const [track, setTrack] = useState<TrackPoint[]>([]);
  const [trackState, setTrackState] = useState<'idle' | 'loading' | 'error' | 'unavailable'>('idle');
  const [now, setNow] = useState(Date.now());
  const bbox = useRef<BBox | null>(null);
  const abort = useRef<AbortController | null>(null);

  // Scheduled route airports (from OAG, passed by the flight details page). Never inferred from callsigns.
  const routeAirports = useMemo<MapAirport[]>(() => {
    const out: MapAirport[] = [];
    for (const [k, role] of [['from', 'origin'], ['to', 'destination']] as const) {
      const a = findAirport(params.get(k) ?? undefined);
      if (a) out.push({ iata: a.iata, lat: a.lat, lon: a.lon, role });
    }
    return out;
  }, [params]);

  const poll = useCallback(async (): Promise<number | void> => {
    if (!bbox.current) return;
    abort.current?.abort();
    const ac = new AbortController(); abort.current = ac;
    try {
      const r = await fetchAircraft(bbox.current, ac.signal);
      setAircraft(r.aircraft); setProvider(r.provider); setLastSuccess(new Date().toISOString()); setError(null);
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
      setError(errMsg(e)); // keep previous aircraft on screen
      return (e as { retryAfterMs?: number }).retryAfterMs;
    } finally { setLoading(false); }
  }, []);

  const poller = useMemo(() => createPoller(poll, trackingPollMs(), browserPollerDeps()), [poll]);
  useEffect(() => () => { poller.stop(); abort.current?.abort(); }, [poller]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 5000); return () => clearInterval(t); }, []);

  const onBounds = useCallback((b: BBox) => {
    bbox.current = b;
    if (!poller.running) poller.start(); else void poller.runNow();
  }, [poller]);

  // Keep the selection's last known position if it drops out of the latest snapshot.
  const current = aircraft.find((a) => a.id === selectedId) ?? null;
  useEffect(() => { if (current) setPinned(current); }, [current]);
  const selected = current ?? (pinned?.id === selectedId ? pinned : null);
  const shown = useMemo(() => (selected && !current ? [...aircraft, selected] : aircraft), [aircraft, selected, current]);

  const select = (id: string | null) => { setSelectedId(id); setTrack([]); setTrackState('idle'); };

  const runSearch = async (raw: string) => {
    const q = raw.trim();
    if (!q) return;
    setSearch({ state: 'loading' });
    setParams((p) => { const n = new URLSearchParams(p); n.set('flight', q.toUpperCase()); return n; }, { replace: true });
    try {
      const r = await fetchFlightTrack(q);
      setSearch({ state: 'done', result: r });
      if (r.matches.length === 1) {
        const a = r.matches[0].aircraft;
        setPinned(a); select(a.id); setFocus({ lat: a.latitude, lon: a.longitude, zoom: 5 });
      }
    } catch (e) { setSearch({ state: 'error', error: errMsg(e) }); }
  };
  const submit = (e: FormEvent) => { e.preventDefault(); void runSearch(query); };
  useEffect(() => { const f = params.get('flight'); if (f) void runSearch(f); /* run once on entry */ }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const loadTrack = async () => {
    if (!selected?.icao24) return;
    setTrackState('loading');
    try { const r = await fetchTrack(selected.icao24); setTrack(r.points); setTrackState(r.points.length ? 'idle' : 'unavailable'); }
    catch (e) { setTrackState(e instanceof FlyawayApiError && e.info.code === 'not_found' ? 'unavailable' : 'error'); }
  };

  const searchAirline = search.result?.matches.some((m) => m.aircraft.id === selectedId) ? search.result.airline : null;
  const linkedRoute = search.result?.matches.some((m) => m.aircraft.id === selectedId) ? routeAirports : [];

  return (
    <div className="flex h-[calc(100dvh-4rem)] flex-col">
      {/* Toolbar */}
      <div className="border-b border-line bg-snow">
        <div className="mx-auto flex max-w-[1600px] flex-col gap-3 px-4 py-3 sm:px-6 lg:flex-row lg:items-center">
          <div className="flex items-center gap-2.5">
            <svg viewBox="0 0 24 24" className="h-6 w-6 text-aero-500" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><circle cx="12" cy="12" r="2" /><path d="M16.2 7.8a6 6 0 0 1 0 8.4M7.8 16.2a6 6 0 0 1 0-8.4M19.1 4.9a10 10 0 0 1 0 14.2M4.9 19.1a10 10 0 0 1 0-14.2" /></svg>
            <div>
              <h1 className="text-lg font-extrabold leading-tight text-ink-900">Live Aircraft Tracking</h1>
              <p className="text-xs text-ink-500">Reported aircraft positions from {provider?.name ?? 'the tracking provider'}</p>
            </div>
          </div>
          <form onSubmit={submit} className="flex flex-1 items-center gap-2 lg:ml-auto lg:max-w-md" role="search">
            <label htmlFor="trk-q" className="sr-only">Flight number</label>
            <input id="trk-q" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search flight (e.g. BA75)" autoComplete="off"
              className="field !py-2.5 font-mono uppercase placeholder:font-sans placeholder:normal-case" />
            <button className="btn-primary !px-3.5 !py-2.5" aria-label="Search flight" disabled={search.state === 'loading'}>
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
            </button>
          </form>
        </div>
      </div>

      {provider?.demo && (
        <div role="status" className="bg-amber-400 px-4 py-1.5 text-center text-xs font-bold text-navy-950">
          DEMO MODE — synthetic aircraft for development. These are not real or live aircraft.
        </div>
      )}

      <div className="relative flex-1 overflow-hidden">
        <FlightMap aircraft={shown} selectedId={selectedId} onSelect={select} onBoundsChange={onBounds}
          airports={linkedRoute} showSimplifiedRoute={linkedRoute.length === 2} track={track} focus={focus} />

        {/* Status strip */}
        <div className="pointer-events-none absolute left-14 right-3 top-3 flex flex-wrap items-center gap-2 sm:left-auto sm:right-3">
          <span className="pointer-events-auto rounded-full bg-snow/95 px-3 py-1.5 text-[11px] font-medium text-ink-700 shadow ring-1 ring-line">
            {loading ? 'Loading aircraft…' : `${aircraft.length.toLocaleString()} aircraft in view`} · updated {lastSuccess ? fmtTime(lastSuccess) : '—'}
          </span>
          {error && <span role="alert" className="pointer-events-auto rounded-full bg-amber-50 px-3 py-1.5 text-[11px] font-semibold text-amber-800 shadow ring-1 ring-amber-200">Data temporarily delayed — {error}</span>}
        </div>

        {/* Search results */}
        {search.state !== 'idle' && !selected && (
          <div className="absolute inset-x-3 bottom-3 max-h-[45%] overflow-y-auto rounded-2xl bg-snow p-4 shadow-2xl ring-1 ring-line sm:inset-x-auto sm:right-3 sm:top-14 sm:bottom-auto sm:w-96">
            {search.state === 'loading' && <p className="text-sm text-ink-600">Searching for a broadcasting aircraft…</p>}
            {search.state === 'error' && <p className="text-sm text-rose-600">{search.error}</p>}
            {search.state === 'done' && search.result && (
              search.result.matches.length === 0 ? (
                <div className="text-sm">
                  <p className="font-semibold text-ink-900">No live aircraft position is available for {search.result.query}.</p>
                  <p className="mt-1 text-ink-500">No aircraft is currently broadcasting callsign {search.result.callsigns.join(', ')}. The flight may not be airborne, may be outside receiver coverage, or the airline may use a different callsign.</p>
                </div>
              ) : (
                <>
                  <p className="text-sm font-semibold text-ink-900">{search.result.matches.length} aircraft broadcasting {search.result.callsigns.join(', ')}</p>
                  <ul className="mt-2 divide-y divide-line">
                    {search.result.matches.map((m) => (
                      <li key={m.aircraft.id}><button className="flex w-full items-center justify-between py-2 text-left text-sm hover:text-aero-600" onClick={() => { setPinned(m.aircraft); select(m.aircraft.id); setFocus({ lat: m.aircraft.latitude, lon: m.aircraft.longitude, zoom: 5 }); }}>
                        <span className="font-mono">{m.callsign} · {m.aircraft.icao24?.toUpperCase() ?? '—'}</span><FreshnessChip iso={m.aircraft.lastUpdated} now={now} />
                      </button></li>
                    ))}
                  </ul>
                </>
              )
            )}
            {search.state === 'done' && <p className="mt-3 text-[11px] text-ink-400">{search.result?.note}</p>}
          </div>
        )}

        {/* Selected aircraft: right panel on desktop, bottom sheet on mobile */}
        {selected && (
          <div className="absolute inset-x-0 bottom-0 max-h-[62%] sm:inset-x-auto sm:bottom-auto sm:right-3 sm:top-14 sm:max-h-[calc(100%-4.5rem)] sm:w-[22rem]">
            <AircraftPanel a={selected} now={now} airline={searchAirline} routeAirports={linkedRoute} track={track} trackState={trackState}
              onClose={() => select(null)} onTrack={loadTrack} />
          </div>
        )}

        {/* Legend + attribution */}
        <div className="pointer-events-none absolute bottom-3 left-3 hidden flex-col gap-1 rounded-xl bg-snow/95 px-3 py-2 text-[10px] text-ink-600 shadow ring-1 ring-line sm:flex">
          <span className="flex items-center gap-2"><svg viewBox="0 0 24 24" className="h-3 w-3 fill-navy-900"><path d="M12 1.5c.8 0 1.4.9 1.4 2.1v5.6l7.9 4.6v2l-7.9-2.4v4.9l2.3 1.8v1.6L12 20.6l-3.7 1.1v-1.6l2.3-1.8v-4.9l-7.9 2.4v-2l7.9-4.6V3.6c0-1.2.6-2.1 1.4-2.1z" /></svg> Aircraft, rotated by reported heading</span>
          <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-amber-400" /> No heading reported</span>
          {linkedRoute.length === 2 && <span className="flex items-center gap-2"><span className="w-4 border-t-2 border-dashed border-cyan-400" /> Simplified route between scheduled airports — not the flown path</span>}
          {track.length > 1 && <span className="flex items-center gap-2"><span className="w-4 border-t-2 border-aero-500" /> Flown path (provider track history)</span>}
          {provider && <span className="mt-0.5 text-ink-400">{provider.attribution}{provider.url && <> · <a className="pointer-events-auto underline" href={provider.url} target="_blank" rel="noreferrer">source</a></>}</span>}
        </div>
      </div>
    </div>
  );
}
