// GET /api/credit?id=<tmdb_id> : who recommended a film (shown as a stamp on its index card)
import { json, tmdbId, type Ctx } from './_lib';

export const onRequestGet = async ({ request, env }: Ctx) => {
  const id = tmdbId(Number(new URL(request.url).searchParams.get('id')));
  if (!id) return json({ names: [], count: 0 });
  const rows = await env.DB.prepare(
    "SELECT v.name, v.kind FROM voices v JOIN films f ON f.tmdb_id = v.tmdb_id WHERE v.tmdb_id = ? AND v.hidden = 0 AND f.status != 'hidden' ORDER BY v.kind = 'recommend' DESC, v.created_at",
  ).bind(id).all<{ name: string | null; kind: string }>();
  const names = rows.results.map((r) => r.name).filter(Boolean) as string[];
  return json({ names: names.slice(0, 5), count: rows.results.length }, 200, { 'cache-control': 'public, max-age=120' });
};
