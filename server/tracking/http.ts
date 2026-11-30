import { ProviderError } from './types.ts';

/** Outbound fetch restricted to an allow-list of https hosts, with timeout and safe error mapping. */
export async function safeFetch(url: string, allowedHosts: string[], init: RequestInit = {}, fetchImpl: typeof fetch = fetch): Promise<Response> {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !allowedHosts.includes(u.hostname)) throw new ProviderError('upstream_error');
  try {
    return await fetchImpl(u.toString(), { ...init, signal: AbortSignal.timeout(Number(process.env.TRACKING_TIMEOUT_MS ?? 12_000)) });
  } catch (e) {
    const timedOut = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError');
    throw new ProviderError(timedOut ? 'timeout' : 'upstream_unavailable');
  }
}
