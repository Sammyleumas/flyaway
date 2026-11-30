// Controlled polling: never overlaps requests, pauses while the page is hidden, stops on dispose,
// and honours provider back-off (Retry-After) by delaying the next run.
export interface PollerDeps {
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (h: unknown) => void;
  isHidden: () => boolean;
  onVisibilityChange: (fn: () => void) => () => void;
  now: () => number;
}

export interface Poller { start(): void; stop(): void; runNow(): Promise<void>; readonly running: boolean; readonly inFlight: boolean }

/** task resolves with an optional back-off (ms) requested by the server. */
export function createPoller(task: () => Promise<number | void>, intervalMs: number, deps: PollerDeps): Poller {
  let timer: unknown = null, active = false, busy = false, lastRun = 0, unsub: (() => void) | null = null, nextDelay = intervalMs;

  const schedule = (ms: number) => {
    if (timer) deps.clearTimeout(timer);
    timer = active && !deps.isHidden() ? deps.setTimeout(tick, ms) : null;
  };
  const tick = async () => {
    timer = null;
    if (!active || deps.isHidden()) return;
    await runNow();
  };
  const runNow = async () => {
    if (busy || !active) return;
    busy = true; lastRun = deps.now();
    try { const backoff = await task(); nextDelay = Math.max(intervalMs, backoff || 0); }
    catch { nextDelay = Math.min(intervalMs * 4, 300_000); } // unexpected error: slow down
    finally { busy = false; schedule(nextDelay); }
  };
  const onVis = () => {
    if (!active) return;
    if (deps.isHidden()) { if (timer) deps.clearTimeout(timer); timer = null; return; }
    const due = lastRun + nextDelay - deps.now();
    if (due <= 0) void runNow(); else schedule(due);
  };
  return {
    start() { if (active) return; active = true; unsub = deps.onVisibilityChange(onVis); void runNow(); },
    stop() { active = false; if (timer) deps.clearTimeout(timer); timer = null; unsub?.(); unsub = null; },
    runNow,
    get running() { return active; },
    get inFlight() { return busy; },
  };
}

export const browserPollerDeps = (): PollerDeps => ({
  setTimeout: (fn, ms) => window.setTimeout(fn, ms),
  clearTimeout: (h) => window.clearTimeout(h as number),
  isHidden: () => document.visibilityState === 'hidden',
  onVisibilityChange: (fn) => { document.addEventListener('visibilitychange', fn); return () => document.removeEventListener('visibilitychange', fn); },
  now: () => Date.now(),
});

/** VITE_TRACKING_POLL_SECONDS (default 15, min 10 — OpenSky's anonymous resolution is ~10 s, max 300). */
export function trackingPollMs(): number {
  const raw = Number(import.meta.env?.VITE_TRACKING_POLL_SECONDS ?? 15);
  return (Number.isFinite(raw) ? Math.min(Math.max(raw, 10), 300) : 15) * 1000;
}
