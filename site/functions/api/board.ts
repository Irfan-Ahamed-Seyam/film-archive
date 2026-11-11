// GET /api/board : everything public about recommendations, in one call:
//   requests  - waiting on the Requests board (most seconded first)
//   watchlist - "coming attractions", each with who recommended it
//   fulfilled - recommended films that have since been watched (now in the collection)
//   mine      - films this visitor has already recommended or seconded (to disable buttons)
import { json, voterId, inCollection, type Ctx, type FilmRow, type VoiceRow } from './_lib';

const poster = (p: string | null, size = 'w342') => (p ? `https://image.tmdb.org/t/p/${size}${p}` : null);

export const onRequestGet = async ({ request, env }: Ctx) => {
  const voter = await voterId(request, env.VOTER_SALT);
  const [films, voices, mine] = await Promise.all([
    env.DB.prepare("SELECT * FROM films WHERE status != 'hidden'").all<FilmRow>(),
    env.DB.prepare('SELECT id, tmdb_id, kind, name, note, created_at FROM voices WHERE hidden = 0 ORDER BY created_at').all<VoiceRow>(),
    env.DB.prepare('SELECT tmdb_id FROM voices WHERE voter = ?').bind(voter).all<{ tmdb_id: number }>(),
  ]);

  const byFilm = new Map<number, VoiceRow[]>();
  for (const v of voices.results) byFilm.set(v.tmdb_id, [...(byFilm.get(v.tmdb_id) ?? []), v]);

  const shape = (f: FilmRow) => {
    const vs = byFilm.get(f.tmdb_id) ?? [];
    const first = vs.find((v) => v.kind === 'recommend') ?? vs[0];
    return {
      tmdb_id: f.tmdb_id, title: f.title, year: f.year, poster: poster(f.poster_path),
      owner: !!f.added_by_owner && !first,
      by: first ? (first.name ?? null) : null,
      note: first?.note ?? null,
      count: vs.length,
      others: vs.filter((v) => v !== first).map((v) => v.name).filter(Boolean).slice(0, 6),
      at: f.status_at,
      slug: inCollection[f.tmdb_id] ?? null,
    };
  };

  const all = films.results.map((f) => ({ f, s: shape(f) }));
  const watched = (x: { f: FilmRow }) => !!inCollection[x.f.tmdb_id];
  return json({
    requests: all.filter((x) => !watched(x) && x.f.status === 'requested').map((x) => x.s)
      .sort((a, b) => b.count - a.count || b.at - a.at),
    watchlist: all.filter((x) => !watched(x) && x.f.status === 'watchlist').map((x) => x.s)
      .sort((a, b) => b.at - a.at),
    fulfilled: all.filter((x) => watched(x) && x.s.count > 0).map((x) => x.s)
      .sort((a, b) => b.at - a.at),
    mine: [...new Set(mine.results.map((m) => m.tmdb_id))],
  });
};
