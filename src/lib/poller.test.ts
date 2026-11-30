import { describe, expect, it } from 'vitest';
import { createPoller, type PollerDeps } from './poller';

function fakeDeps() {
  let t = 0, hidden = false, seq = 0;
  const timers = new Map<number, { at: number; fn: () => void }>();
  const listeners = new Set<() => void>();
  const deps: PollerDeps = {
    setTimeout: (fn, ms) => { const id = ++seq; timers.set(id, { at: t + ms, fn }); return id; },
    clearTimeout: (h) => { timers.delete(h as number); },
    isHidden: () => hidden,
    onVisibilityChange: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    now: () => t,
  };
  const advance = async (ms: number) => {
    t += ms;
    for (const [id, x] of [...timers]) if (x.at <= t) { timers.delete(id); x.fn(); await Promise.resolve(); await Promise.resolve(); }
  };
  const setHidden = (h: boolean) => { hidden = h; listeners.forEach((l) => l()); };
  return { deps, advance, setHidden, timers, listeners };
}
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('poller', () => {
  it('runs immediately, then on the interval', async () => {
    const f = fakeDeps(); let n = 0;
    const p = createPoller(async () => { n++; }, 15_000, f.deps);
    p.start(); await flush(); expect(n).toBe(1);
    await f.advance(14_000); expect(n).toBe(1);
    await f.advance(1_000); await flush(); expect(n).toBe(2);
    p.stop();
  });
  it('never overlaps requests', async () => {
    const f = fakeDeps(); let n = 0; let release!: () => void;
    const p = createPoller(() => { n++; return new Promise<void>((r) => { release = r; }); }, 10_000, f.deps);
    p.start(); await flush();
    expect(p.inFlight).toBe(true);
    await p.runNow(); // ignored while busy
    expect(n).toBe(1);
    release(); await flush(); expect(p.inFlight).toBe(false);
    p.stop();
  });
  it('pauses while hidden and resumes when visible', async () => {
    const f = fakeDeps(); let n = 0;
    const p = createPoller(async () => { n++; }, 10_000, f.deps);
    p.start(); await flush();
    f.setHidden(true); expect(f.timers.size).toBe(0);
    await f.advance(60_000); expect(n).toBe(1);
    f.setHidden(false); await flush(); expect(n).toBe(2); // overdue → runs at once
    p.stop();
  });
  it('honours server back-off and stops cleanly', async () => {
    const f = fakeDeps(); let n = 0;
    const p = createPoller(async () => { n++; return 60_000; }, 10_000, f.deps);
    p.start(); await flush();
    await f.advance(30_000); expect(n).toBe(1);
    await f.advance(30_000); await flush(); expect(n).toBe(2);
    p.stop(); expect(f.timers.size).toBe(0); expect(f.listeners.size).toBe(0);
    await f.advance(120_000); expect(n).toBe(2);
  });
});
