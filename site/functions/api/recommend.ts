// POST /api/recommend  { tmdb_id, name?, note?, token }
// A visitor recommends a film. If someone already recommended it, this counts as seconding it.
import { json, fail, readJson, cleanText, tmdbId, humanCheck, voterId, tooMany, tmdb, inCollection, newTicket, type Ctx, type FilmRow } from './_lib';

export const onRequestPost = async ({ request, env }: Ctx) => {
  const body = await readJson(request);
  if (!body) return fail(400, 'Bad request.');
  const id = tmdbId(body.tmdb_id);
  if (!id) return fail(400, 'Pick a film from the search first.');
  const name = cleanText(body.name, 40);
  if (!name.ok) return fail(422, name.why, { field: 'name' });
  const note = cleanText(body.note, 160);
  if (!note.ok) return fail(422, note.why, { field: 'note' });

  if (inCollection[id]) return fail(409, 'Already in the collection: watched it!', { state: 'watched', slug: inCollection[id] });

  if (!(await humanCheck(body.token, request, env.TURNSTILE_SECRET))) return fail(403, 'Could not verify you are human. Please try again.');

  const voter = await voterId(request, env.VOTER_SALT);
  if (await tooMany(env, voter, 'recommend', 3)) return fail(429, 'That is plenty for one hour. Thank you! Come back later.');

  const now = Date.now();
  const ticket = newTicket();
  const existing = await env.DB.prepare('SELECT * FROM films WHERE tmdb_id = ?').bind(id).first<FilmRow>();

  if (!existing) {
    // fetch the real title/year/poster from TMDB rather than trusting the browser
    let film: { title: string; release_date?: string; poster_path: string | null; adult?: boolean };
    try { film = await tmdb(env, `/movie/${id}`); } catch { return fail(404, 'That film could not be found.'); }
    if (film.adult) return fail(422, 'That film cannot be recommended here.');
    await env.DB.batch([
      env.DB.prepare('INSERT INTO films (tmdb_id, title, year, poster_path, status, created_at, status_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(id, film.title, film.release_date ? Number(film.release_date.slice(0, 4)) : null, film.poster_path, 'requested', now, now),
      env.DB.prepare('INSERT INTO voices (tmdb_id, kind, name, note, voter, created_at, ticket) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(id, 'recommend', name.value, note.value, voter, now, ticket),
    ]);
    return json({ ok: true, state: 'requested', seconded: false, ticket }, 201);
  }

  if (existing.status === 'hidden') return json({ ok: true, state: 'requested', seconded: false }, 201); // quietly accepted
  const mine = await env.DB.prepare('SELECT 1 FROM voices WHERE tmdb_id = ? AND voter = ?').bind(id, voter).first();
  if (mine) return fail(409, 'You have already recommended this one.', { state: existing.status });
  await env.DB.prepare('INSERT INTO voices (tmdb_id, kind, name, note, voter, created_at, ticket) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(id, 'second', name.value, note.value, voter, now, ticket).run();
  return json({ ok: true, state: existing.status, seconded: true, ticket }, 201);
};
