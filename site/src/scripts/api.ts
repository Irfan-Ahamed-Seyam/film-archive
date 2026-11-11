// Browser-side helpers for the recommendations API.
export type Card = {
  tmdb_id: number; title: string; year: number | null; poster: string | null;
  owner: boolean; by: string | null; note: string | null; count: number; others: string[]; at: number; slug: string | null;
};
export type BoardData = { requests: Card[]; watchlist: Card[]; fulfilled: Card[]; mine: number[] };
export type SearchHit = { id: number; title: string; year: number | null; poster: string | null; state: 'watched' | 'requested' | 'watchlist' | null; slug: string | null };

export async function api<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<{ ok: boolean; status: number; data: T & { error?: string } }> {
  const opts: RequestInit = { ...init };
  if (init?.json !== undefined) {
    opts.method = opts.method ?? 'POST';
    opts.body = JSON.stringify(init.json);
    opts.headers = { 'content-type': 'application/json', ...(init.headers ?? {}) };
  }
  try {
    const r = await fetch(`/api/${path}`, opts);
    const data = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, data };
  } catch {
    return { ok: false, status: 0, data: { error: 'The archive could not be reached. Check your connection.' } as T & { error: string } };
  }
}

export const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** "Sarah", "Sarah & Rafi", "Sarah, Rafi & 3 others": names are escaped */
export function credit(c: Pick<Card, 'by' | 'others' | 'count'>) {
  const names = [c.by ?? 'a visitor', ...c.others].map(esc);
  const extra = c.count - names.length;
  if (extra > 0) return `${names.join(', ')} &amp; ${extra} other${extra > 1 ? 's' : ''}`;
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} &amp; ${names.at(-1)}` : names[0];
}

export const debounce = <A extends unknown[]>(fn: (...a: A) => void, ms: number) => {
  let t = 0;
  return (...a: A) => { clearTimeout(t); t = window.setTimeout(() => fn(...a), ms); };
};
