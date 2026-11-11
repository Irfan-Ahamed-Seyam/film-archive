// POST /api/second  { tmdb_id, name? } : "me too" on a film that is already requested or on the watchlist.
import { json, fail, readJson, cleanText, tmdbId, voterId, tooMany, newTicket, type Ctx, type FilmRow } from './_lib';

export const onRequestPost = async ({ request, env }: Ctx) => {
  const body = await readJson(request);
  const id = tmdbId(body?.tmdb_id);
  if (!id) return fail(400, 'Bad request.');
  const name = cleanText(body!.name, 40);
  if (!name.ok) return fail(422, name.why, { field: 'name' });

  const film = await env.DB.prepare('SELECT * FROM films WHERE tmdb_id = ?').bind(id).first<FilmRow>();
  if (!film || film.status === 'hidden') return fail(404, 'That request is no longer here.');

  const voter = await voterId(request, env.VOTER_SALT);
  if (await tooMany(env, voter, 'any', 20)) return fail(429, 'Easy there. Try again in a while.');
  const ticket = newTicket();
  const res = await env.DB.prepare('INSERT OR IGNORE INTO voices (tmdb_id, kind, name, voter, created_at, ticket) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, 'second', name.value, voter, Date.now(), ticket).run();
  if (!res.meta.changes) return fail(409, 'You have already seconded this one.');
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM voices WHERE tmdb_id = ? AND hidden = 0').bind(id).first<{ n: number }>();
  return json({ ok: true, count: n?.n ?? 0, ticket });
};
