// GET /api/tickets?c=8164-K7QM2X,2290-ABCDEF : the status of up to 20 tickets.
// A ticket is its own key: whoever holds the code may see that one suggestion's progress.
import { json, isTicket, inCollection, type Ctx } from './_lib';

type Row = { ticket: string; kind: string; name: string | null; created_at: number; hidden: number;
  tmdb_id: number; title: string; year: number | null; poster_path: string | null; status: string; status_at: number };

export const onRequestGet = async ({ request, env }: Ctx) => {
  const codes = [...new Set((new URL(request.url).searchParams.get('c') ?? '').split(',').map((s) => s.trim().toUpperCase()))]
    .filter(isTicket).slice(0, 20);
  if (!codes.length) return json({ tickets: [] });
  const rows = await env.DB.prepare(
    `SELECT v.ticket, v.kind, v.name, v.created_at, v.hidden, f.tmdb_id, f.title, f.year, f.poster_path, f.status, f.status_at
       FROM voices v JOIN films f ON f.tmdb_id = v.tmdb_id WHERE v.ticket IN (${codes.map(() => '?').join(',')})`,
  ).bind(...codes).all<Row>();
  const counts = rows.results.length
    ? (await env.DB.prepare(`SELECT tmdb_id, COUNT(*) AS n FROM voices WHERE hidden = 0 AND tmdb_id IN (${rows.results.map(() => '?').join(',')}) GROUP BY tmdb_id`)
        .bind(...rows.results.map((r) => r.tmdb_id)).all<{ tmdb_id: number; n: number }>()).results
    : [];
  const n = new Map(counts.map((c) => [c.tmdb_id, c.n]));
  return json({
    tickets: rows.results.map((r) => ({
      code: r.ticket, kind: r.kind, name: r.hidden ? null : r.name, tmdb_id: r.tmdb_id, title: r.title, year: r.year,
      poster: r.poster_path ? `https://image.tmdb.org/t/p/w342${r.poster_path}` : null,
      // the journey: suggested -> watchlist -> watched (or removed by the owner)
      status: inCollection[r.tmdb_id] ? 'watched' : r.status === 'hidden' ? 'removed' : r.status === 'watchlist' ? 'watchlist' : 'suggested',
      slug: inCollection[r.tmdb_id] ?? null,
      suggested_at: r.created_at,
      status_at: r.status_at,
      count: n.get(r.tmdb_id) ?? 0,
    })),
  });
};
