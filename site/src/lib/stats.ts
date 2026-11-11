// Everything the Stats page shows, computed at build time from films.json.
import { films, language, country, type Film } from './films';

const movies = films.filter((f) => f.kind === 'movie');
const standup = films.filter((f) => f.kind === 'standup');

const tally = <K>(items: Film[], keys: (f: Film) => K[]) => {
  const m = new Map<K, Film[]>();
  for (const f of items) for (const k of keys(f)) m.set(k, [...(m.get(k) ?? []), f]);
  return [...m].map(([key, list]) => ({ key, films: list, count: list.length }))
    .sort((a, b) => b.count - a.count || String(a.key).localeCompare(String(b.key)));
};

const minutes = films.reduce((s, f) => s + (f.runtime ?? 0), 0);
const withRuntime = movies.filter((f) => f.runtime);
const byRuntime = withRuntime.slice().sort((a, b) => a.runtime! - b.runtime!);
const byDate = movies.filter((f) => f.release_date).sort((a, b) => a.release_date!.localeCompare(b.release_date!));

const decadesAll = tally(movies, (f) => (f.year ? [Math.floor(f.year / 10) * 10] : []));
const first = Math.min(...decadesAll.map((d) => d.key)), last = Math.max(...decadesAll.map((d) => d.key));
// every decade on the axis, including empty ones (the 1980s gap is part of the story)
const decades = Array.from({ length: (last - first) / 10 + 1 }, (_, i) => first + i * 10).map((d) => {
  const hit = decadesAll.find((x) => x.key === d);
  const list = (hit?.films ?? []).slice().sort((a, b) => (a.year ?? 0) - (b.year ?? 0));
  return { key: d, label: `${d}s`, films: list, count: list.length, hours: Math.round(list.reduce((s, f) => s + (f.runtime ?? 0), 0) / 60) };
});

const directors = tally(movies, (f) => f.directors);
const actors = tally(movies, (f) => f.cast.map((c) => c.name)); // stand-up excluded: a comic 'starring' in their own special isn't acting
const genres = tally(movies, (f) => f.genres);
const languages = tally(films, (f) => (f.language ? [f.language] : []));
const countries = tally(films, (f) => f.countries);

const byYearDesc = (l: Film[]) => l.slice().sort((a, b) => (b.year ?? 0) - (a.year ?? 0));

export const ledger = {
  totals: {
    films: movies.length,
    standup: standup.length,
    all: films.length,
    hours: Math.round(minutes / 60),
    days: Math.round(minutes / 60 / 24),
    avgRuntime: Math.round(withRuntime.reduce((s, f) => s + f.runtime!, 0) / withRuntime.length),
    languages: languages.length,
    countries: countries.length,
    directors: directors.length,
    actors: actors.length,
    boxSetFilms: films.filter((f) => f.collection).length,
  },
  records: {
    longest: byRuntime.at(-1)!,
    shortest: byRuntime[0],
    oldest: byDate[0],
    newest: byDate.at(-1)!,
  },
  decades,
  directors: directors.slice(0, 10).map((d) => ({ ...d, films: byYearDesc(d.films) })),
  actors: actors.slice(0, 10).map((d) => ({ ...d, films: byYearDesc(d.films) })),
  genres: genres.slice(0, 12),
  languages: languages.map((l) => ({ ...l, name: language(l.key) })),
  countries: countries.map((c) => ({ ...c, name: country(c.key) })),
};
