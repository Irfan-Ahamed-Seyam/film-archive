import raw from '../data/films.json';

// No brand name on purpose: the site is simply the films.
export const HOME_TITLE = 'Movies I’ve watched';

export type Film = {
  id: number; no: number; slug: string; kind: 'movie' | 'standup';
  title: string; original_title: string | null; year: number | null;
  runtime: number | null; language: string | null; countries: string[];
  genres: string[]; tagline: string | null; overview: string;
  directors: string[]; cast: { name: string; character: string | null }[];
  collection: { id: number; name: string } | null;
  poster: string | null; thumb: string | null; backdrop_path: string | null;
  color: { glow: string; ink: string; hue: number };
};

export const films = raw as Film[];
export const TOTAL = films.length;

export const catNo = (n: number) => `Nº ${String(n).padStart(4, '0')}`;

export const runtime = (m: number | null) =>
  !m ? '-' : m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;

const langNames = new Intl.DisplayNames(['en'], { type: 'language' });
const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
export const language = (code: string | null) => {
  if (!code) return '-';
  if (code === 'cn') return 'Cantonese'; // TMDB's own code
  try { return langNames.of(code) ?? code; } catch { return code; }
};
export const country = (code: string) => {
  try { return regionNames.of(code) ?? code; } catch { return code; }
};

export const roman = (n: number) => {
  const map: [number, string][] = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let s = ''; for (const [v, r] of map) while (n >= v) { s += r; n -= v; } return s;
};

export const shortDirector = (f: Film) =>
  f.kind === 'standup' ? 'Stand-up' : (f.directors[0] ?? '');

// deterministic pseudo-random, so the build is stable
export function seeded(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

export const boxSets = (() => {
  const map = new Map<number, { id: number; name: string; films: Film[] }>();
  for (const f of films) {
    if (!f.collection) continue;
    const e = map.get(f.collection.id) ?? { id: f.collection.id, name: f.collection.name, films: [] };
    e.films.push(f);
    map.set(f.collection.id, e);
  }
  return [...map.values()]
    .filter((b) => b.films.length >= 2)
    .map((b) => ({
      ...b,
      name: b.name.replace(/\s*[-–]?\s*Collection$/i, '').trim(),
      films: b.films.sort((a, z) => (a.year ?? 0) - (z.year ?? 0)),
    }))
    .sort((a, z) => z.films.length - a.films.length || a.name.localeCompare(z.name));
})();
