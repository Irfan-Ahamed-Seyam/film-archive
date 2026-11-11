// /api/admin : the owner's controls. Requires "Authorization: Bearer <ADMIN_TOKEN>".
//   GET                                    everything, including hidden items and every voice
//   POST { action: 'watchlist', tmdb_id }  move a request onto the watchlist
//   POST { action: 'requested', tmdb_id }  move it back to the Requests board
//   POST { action: 'hide' | 'unhide', tmdb_id }
//   POST { action: 'delete', tmdb_id }     remove the film and its voices for good
//   POST { action: 'add', tmdb_id }        owner adds a film straight to the watchlist
//   POST { action: 'hide-voice' | 'unhide-voice', voice_id }
import { json, fail, readJson, tmdbId, tmdb, isAdmin, inCollection, type Ctx, type FilmRow, type VoiceRow } from './_lib';

export const onRequest = async ({ request, env }: Ctx) => {
  if (!isAdmin(request, env)) return fail(401, 'Not authorised.');

  if (request.method === 'GET') {
    const [films, voices] = await Promise.all([
      env.DB.prepare('SELECT * FROM films ORDER BY status_at DESC').all<FilmRow>(),
      env.DB.prepare('SELECT id, tmdb_id, kind, name, note, hidden, created_at FROM voices ORDER BY created_at').all<VoiceRow>(),
    ]);
    return json({
      films: films.results.map((f) => ({
        ...f,
        watched: !!inCollection[f.tmdb_id],
        poster: f.poster_path ? `https://image.tmdb.org/t/p/w154${f.poster_path}` : null,
        voices: voices.results.filter((v) => v.tmdb_id === f.tmdb_id),
      })),
    });
  }
  if (request.method !== 'POST') return fail(405, 'Method not allowed.');

  const body = await readJson(request);
  if (!body) return fail(400, 'Bad request.');
  const now = Date.now();
  const action = body.action;

  if (action === 'hide-voice' || action === 'unhide-voice') {
    const vid = tmdbId(body.voice_id);
    if (!vid) return fail(400, 'voice_id required.');
    await env.DB.prepare('UPDATE voices SET hidden = ? WHERE id = ?').bind(action === 'hide-voice' ? 1 : 0, vid).run();
    return json({ ok: true });
  }

  const id = tmdbId(body.tmdb_id);
  if (!id) return fail(400, 'tmdb_id required.');

  if (action === 'add') {
    if (inCollection[id]) return fail(409, 'Already in the collection.');
    let film: { title: string; release_date?: string; poster_path: string | null };
    try { film = await tmdb(env, `/movie/${id}`); } catch { return fail(404, 'Film not found on TMDB.'); }
    await env.DB.prepare(
      `INSERT INTO films (tmdb_id, title, year, poster_path, status, added_by_owner, created_at, status_at)
       VALUES (?, ?, ?, ?, 'watchlist', 1, ?, ?)
       ON CONFLICT (tmdb_id) DO UPDATE SET status = 'watchlist', status_at = excluded.status_at`,
    ).bind(id, film.title, film.release_date ? Number(film.release_date.slice(0, 4)) : null, film.poster_path, now, now).run();
    return json({ ok: true });
  }

  const film = await env.DB.prepare('SELECT * FROM films WHERE tmdb_id = ?').bind(id).first<FilmRow>();
  if (!film) return fail(404, 'No such film.');

  const setStatus = (s: string) => env.DB.prepare('UPDATE films SET status = ?, status_at = ? WHERE tmdb_id = ?').bind(s, now, id).run();
  switch (action) {
    case 'watchlist': await setStatus('watchlist'); break;
    case 'requested': await setStatus('requested'); break;
    case 'hide': await setStatus('hidden'); break;
    case 'unhide': await setStatus('requested'); break;
    case 'delete': await env.DB.batch([
      env.DB.prepare('DELETE FROM voices WHERE tmdb_id = ?').bind(id),
      env.DB.prepare('DELETE FROM films WHERE tmdb_id = ?').bind(id),
    ]); break;
    default: return fail(400, 'Unknown action.');
  }
  return json({ ok: true });
};
