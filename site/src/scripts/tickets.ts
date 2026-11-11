// Tickets the visitor holds, remembered in their own browser, and the "good news" note
// that appears when one of their suggestions moves along.
import { gsap } from 'gsap';
import { api, esc } from './api';

export type Status = 'suggested' | 'watchlist' | 'watched' | 'removed';
export type Ticket = {
  code: string; kind: string; name: string | null; tmdb_id: number; title: string; year: number | null;
  poster: string | null; status: Status; slug: string | null; suggested_at: number; status_at: number; count: number;
};
type Saved = { code: string; title: string; seen: Status };

const KEY = 'archive:tickets';
const read = (): Saved[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]'); } catch { return []; } };
const write = (l: Saved[]) => { try { localStorage.setItem(KEY, JSON.stringify(l.slice(-30))); } catch {} };

export function remember(code: string, title: string) {
  const l = read().filter((t) => t.code !== code);
  l.push({ code, title, seen: 'suggested' });
  write(l);
}
export function markSeen(code: string, status: Status) {
  write(read().map((t) => (t.code === code ? { ...t, seen: status } : t)));
}

export const ticketUrl = (code: string) => `/ticket/?c=${encodeURIComponent(code)}`;
export const fetchTickets = (codes: string[]) => api<{ tickets: Ticket[] }>(`tickets?c=${codes.map(encodeURIComponent).join(',')}`);

const RANK: Record<Status, number> = { removed: -1, suggested: 0, watchlist: 1, watched: 2 };
const NEWS: Partial<Record<Status, (t: string) => string>> = {
  watchlist: (t) => `<b>${t}</b> is on the watchlist, thanks to you.`,
  watched: (t) => `<b>${t}</b> has been watched, and your name is on its card.`,
};

/** Once per browser session: if any held ticket moved forward, slide in a small note. */
export async function checkNews() {
  try { if (sessionStorage.getItem('archive:news-checked')) return; sessionStorage.setItem('archive:news-checked', '1'); } catch { return; }
  const held = read();
  if (!held.length) return;
  const r = await fetchTickets(held.map((t) => t.code));
  if (!r.ok) return;
  const moved = r.data.tickets.filter((t) => {
    const was = held.find((h) => h.code === t.code)?.seen ?? 'suggested';
    return RANK[t.status] > RANK[was] && NEWS[t.status];
  }).sort((a, b) => RANK[b.status] - RANK[a.status]);
  if (!moved.length) return;
  const t = moved[0];
  const note = document.createElement('aside');
  note.className = 'news';
  note.setAttribute('role', 'status');
  note.innerHTML = `<span class="news-kicker">Good news</span>
    <p>${NEWS[t.status]!(esc(t.title))}${moved.length > 1 ? ` <i>(+${moved.length - 1} more)</i>` : ''}</p>
    <a href="${t.slug && t.status === 'watched' ? `/film/${esc(t.slug)}/` : ticketUrl(t.code)}">See it</a>
    <button type="button" aria-label="Dismiss">×</button>`;
  document.body.append(note);
  const close = () => gsap.to(note, { y: 40, opacity: 0, duration: .35, onComplete: () => note.remove() });
  note.querySelector('button')!.addEventListener('click', close);
  note.querySelector('a')!.addEventListener('click', () => note.remove());
  gsap.from(note, { y: 60, opacity: 0, duration: .7, ease: 'back.out(1.4)', delay: 1.2 });
  for (const m of moved) markSeen(m.code, m.status);
}
