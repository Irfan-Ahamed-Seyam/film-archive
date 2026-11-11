// Shared helpers for the Pages Functions. Files starting with "_" are not routes.
import collection from './_collection.json';

export interface Env {
  DB: D1Database;
  TMDB_API_KEY: string;
  TURNSTILE_SECRET: string;
  ADMIN_TOKEN: string;
  VOTER_SALT: string;
}
export type Ctx = EventContext<Env, string, Record<string, unknown>>;

/** tmdb id -> site slug, for every film already in the collection */
export const inCollection = collection as Record<string, string>;

export const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
export const fail = (status: number, message: string, extra: Record<string, unknown> = {}) =>
  json({ error: message, ...extra }, status);

/** A stable, anonymous id for a visitor: salted hash of their IP. The IP itself is never stored. */
export async function voterId(req: Request, salt: string) {
  const ip = req.headers.get('CF-Connecting-IP') ?? '127.0.0.1';
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}|${ip}`));
  return [...new Uint8Array(buf)].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Cloudflare Turnstile: the invisible "are you human" check. */
export async function humanCheck(token: unknown, req: Request, secret: string) {
  if (typeof token !== 'string' || !token) return false;
  const body = new FormData();
  body.append('secret', secret);
  body.append('response', token);
  const ip = req.headers.get('CF-Connecting-IP');
  if (ip) body.append('remoteip', ip);
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
  const out = (await r.json()) as { success: boolean };
  return out.success === true;
}

// ---- text hygiene -----------------------------------------------------------
const LINK = /(https?:\/\/|www\.|\.(com|net|org|io|ru|xyz|top|info|biz)\b|@)/i;
// A short, deliberately conservative list; anything matching is refused outright.
const BLOCKED = /\b(fuck|shit|cunt|nigg|fag|retard|whore|slut|bitch|porn|casino|viagra|crypto|bitcoin|onlyfans)\w*/i;

export function cleanText(v: unknown, max: number): { ok: true; value: string | null } | { ok: false; why: string } {
  if (v == null || v === '') return { ok: true, value: null };
  if (typeof v !== 'string') return { ok: false, why: 'Invalid text.' };
  const t = v.normalize('NFC').replace(/[\u0000-\u001f\u007f​-‏‪-‮]/g, '').replace(/\s+/g, ' ').trim();
  if (!t) return { ok: true, value: null };
  if (t.length > max) return { ok: false, why: `Please keep it under ${max} characters.` };
  if (LINK.test(t)) return { ok: false, why: 'Links and email addresses are not allowed.' };
  if (BLOCKED.test(t)) return { ok: false, why: "Let's keep it friendly." };
  return { ok: true, value: t };
}

export async function readJson(req: Request): Promise<Record<string, unknown> | null> {
  if (!(req.headers.get('content-type') ?? '').includes('application/json')) return null;
  const len = Number(req.headers.get('content-length') ?? 0);
  if (len > 4096) return null;
  try { const v = await req.json(); return v && typeof v === 'object' ? (v as Record<string, unknown>) : null; }
  catch { return null; }
}

export const tmdbId = (v: unknown) => (Number.isInteger(v) && (v as number) > 0 && (v as number) < 1e9 ? (v as number) : null);

export async function tmdb<T>(env: Env, path: string, params: Record<string, string> = {}) {
  const u = new URL(`https://api.themoviedb.org/3${path}`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  u.searchParams.set('api_key', env.TMDB_API_KEY);
  const r = await fetch(u, { cf: { cacheTtl: 86400, cacheEverything: true } } as RequestInit);
  if (!r.ok) throw new Error(`TMDB ${r.status}`);
  return (await r.json()) as T;
}

/** Rate limit per visitor, counted from their own voices in the database. */
export async function tooMany(env: Env, voter: string, kind: 'recommend' | 'second' | 'any', perHour: number) {
  const since = Date.now() - 3600_000;
  const q = kind === 'any'
    ? env.DB.prepare('SELECT COUNT(*) AS n FROM voices WHERE voter = ? AND created_at > ?').bind(voter, since)
    : env.DB.prepare('SELECT COUNT(*) AS n FROM voices WHERE voter = ? AND kind = ? AND created_at > ?').bind(voter, kind, since);
  const row = await q.first<{ n: number }>();
  return (row?.n ?? 0) >= perHour;
}

/** Ticket code like "8164-K7QM2X": a friendly number plus 6 random characters (~30 bits, not guessable). */
export function newTicket() {
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L
  const r = crypto.getRandomValues(new Uint8Array(8));
  const num = 1000 + (((r[0] << 8) | r[1]) % 9000);
  return `${num}-${[...r.slice(2)].map((b) => abc[b % abc.length]).join('')}`;
}
export const isTicket = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-[A-Z2-9]{6}$/.test(v);

export const isAdmin = (req: Request, env: Env) => {
  const h = req.headers.get('authorization') ?? '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (!env.ADMIN_TOKEN || token.length !== env.ADMIN_TOKEN.length) return false;
  // constant-time comparison
  let diff = 0;
  for (let i = 0; i < token.length; i++) diff |= token.charCodeAt(i) ^ env.ADMIN_TOKEN.charCodeAt(i);
  return diff === 0;
};

export type FilmRow = { tmdb_id: number; title: string; year: number | null; poster_path: string | null; status: string; added_by_owner: number; created_at: number; status_at: number };
export type VoiceRow = { id: number; tmdb_id: number; kind: string; name: string | null; note: string | null; hidden: number; created_at: number; voter?: string };
