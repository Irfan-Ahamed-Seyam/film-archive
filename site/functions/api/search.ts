// GET /api/search?q=… : film search for the "recommend a film" box (TMDB proxied, key stays server-side)
import { json, fail, tmdb, inCollection, type Ctx } from './_lib';

type Hit = { id: number; title: string; release_date?: string; poster_path: string | null; vote_count: number; adult?: boolean };

export const onRequestGet = async ({ request, env }: Ctx) => {
  const q = (new URL(request.url).searchParams.get('q') ?? '').trim().slice(0, 80);
  if (q.length < 2) return json({ results: [] });
  try {
    const data = await tmdb<{ results: Hit[] }>(env, '/search/movie', { query: q, include_adult: 'false' });
    const ids = data.results.slice(0, 8).map((r) => r.id);
    const known = ids.length
      ? (await env.DB.prepare(`SELECT tmdb_id, status FROM films WHERE tmdb_id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all<{ tmdb_id: number; status: string }>()).results
      : [];
    const status = new Map(known.map((k) => [k.tmdb_id, k.status]));
    const results = data.results
      .filter((r) => !r.adult)
      .slice(0, 8)
      .map((r) => ({
        id: r.id,
        title: r.title,
        year: r.release_date ? Number(r.release_date.slice(0, 4)) : null,
        poster: r.poster_path ? `https://image.tmdb.org/t/p/w154${r.poster_path}` : null,
        // where this film already is, so the form can say so before anyone submits
        state: inCollection[r.id] ? 'watched' : status.get(r.id) === 'hidden' ? null : status.get(r.id) ?? null,
        slug: inCollection[r.id] ?? null,
      }));
    return json({ results }, 200, { 'cache-control': 'public, max-age=300' });
  } catch {
    return fail(502, 'Film search is unavailable right now.');
  }
};
