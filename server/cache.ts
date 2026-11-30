// Short-lived, per-instance response cache + in-flight request de-duplication.
// - Keyed by the full OAG request URL (which encodes every search parameter). Never keyed by or storing credentials.
// - TTL is configurable via OAG_CACHE_TTL_SECONDS (default 60, max 300). Set 0 to disable caching entirely,
//   e.g. if your OAG licence does not permit it. In-flight de-duplication still applies (it stores nothing).
// - Only successful, normalised responses are cached; responses carry their original fetchedAt so the UI
//   never presents a cached result as freshly retrieved.
interface Entry<T> { value: T; expires: number }
const store = new Map<string, Entry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();
const MAX_ENTRIES = 500;

export function cacheTtlMs(): number {
  const raw = Number(process.env.OAG_CACHE_TTL_SECONDS ?? 60);
  return Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 300) * 1000 : 60_000;
}

export function cacheGet<T>(key: string, now = Date.now()): T | undefined {
  const e = store.get(key);
  if (!e) return undefined;
  if (e.expires <= now) { store.delete(key); return undefined; }
  return e.value as T;
}

/** Status refreshes use their own, shorter TTL (OAG_STATUS_CACHE_SECONDS, default 15, max 60). */
export function statusCacheTtlMs(): number {
  const raw = Number(process.env.OAG_STATUS_CACHE_SECONDS ?? 15);
  return Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 60) * 1000 : 15_000;
}

export function cacheSet<T>(key: string, value: T, now = Date.now(), ttlMs = cacheTtlMs()) {
  const ttl = ttlMs;
  if (ttl <= 0) return;
  if (store.size >= MAX_ENTRIES) store.delete(store.keys().next().value as string);
  store.set(key, { value, expires: now + ttl });
}

/** Run `fn` once for concurrent callers sharing `key`. */
export function dedupe<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = inflight.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const p = fn().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

export function _resetCache() { store.clear(); inflight.clear(); }
