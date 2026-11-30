// Admin API client. The token is held in memory only (never localStorage); every request is authorized server-side.
let token: string | null = null;
export const setAdminToken = (t: string | null) => { token = t; };
export const hasAdminToken = () => !!token;
export class AdminError extends Error { constructor(public status: number, msg: string) { super(msg); } }
export async function adminGet<T>(path: string, params: Record<string, string | undefined> = {}): Promise<T> {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][]);
  const res = await fetch(`/api/admin/${path}${q.size ? `?${q}` : ''}`, { headers: { Authorization: `Bearer ${token ?? ''}`, Accept: 'application/json' }, cache: 'no-store' });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`; try { msg = (await res.json()).error ?? msg; } catch { /* */ }
    throw new AdminError(res.status, msg);
  }
  return res.json() as Promise<T>;
}
