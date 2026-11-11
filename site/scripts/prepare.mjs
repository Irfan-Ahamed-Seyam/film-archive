// Turns the pipeline output (../data) into what the site needs:
//   public/img/p/<id>.webp  poster, 342px wide (detail + collection)
//   public/img/t/<id>.webp  thumbnail, 180px wide (the drifting wall)
//   src/data/films.json     films + catalog number, slug, signature colours
// Images are only re-encoded when missing, so re-runs are quick.
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const SITE = path.resolve(import.meta.dirname, '..');
const DATA = path.resolve(SITE, '../data');
const OUT_P = path.join(SITE, 'public/img/p');
const OUT_T = path.join(SITE, 'public/img/t');
await fs.mkdir(OUT_P, { recursive: true });
await fs.mkdir(OUT_T, { recursive: true });
await fs.mkdir(path.join(SITE, 'src/data'), { recursive: true });

const films = JSON.parse(await fs.readFile(path.join(DATA, 'movies.json'), 'utf8'));
// colours already chosen for a film are kept, so they never drift between builds
const previous = new Map();
try {
  for (const f of JSON.parse(await fs.readFile(path.join(SITE, 'src/data/films.json'), 'utf8'))) previous.set(f.id, f.color);
} catch {}
const exists = (f) => fs.access(f).then(() => true, () => false);

// ---- colour helpers -------------------------------------------------------
function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0; const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
  }
  return [h, s, l];
}
const hsl = (h, s, l) => `hsl(${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`;

// The poster's "signature" colour: the most prominent *saturated* hue, so a
// mostly-black poster with an orange title still reads as orange.
async function signature(file) {
  const { data } = await sharp(file).resize(36, 54, { fit: 'fill' }).removeAlpha().raw()
    .toBuffer({ resolveWithObject: true });
  const bins = Array.from({ length: 24 }, () => ({ w: 0, h: 0, s: 0, l: 0 }));
  let grey = 0;
  for (let i = 0; i < data.length; i += 3) {
    const [h, s, l] = rgbToHsl(data[i], data[i + 1], data[i + 2]);
    const w = s * (1 - Math.abs(l - 0.5) * 2); // vivid mid-tones count most
    if (s < 0.18 || l < 0.08 || l > 0.92) { grey++; continue; }
    const b = bins[Math.floor(h / 15) % 24];
    b.w += w; b.h += h * w; b.s += s * w; b.l += l * w;
  }
  const best = bins.reduce((a, b) => (b.w > a.w ? b : a));
  if (best.w < 1.5) return { h: 32, s: 0.25, l: 0.45, muted: true }; // b&w poster -> warm sepia
  return { h: best.h / best.w, s: best.s / best.w, l: best.l / best.w, muted: false };
}

// ---- main -----------------------------------------------------------------
const slugs = new Set();
const slugify = (s) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'film';

// catalogue order = the order of the collector's own list
const order = films.slice().sort((a, b) => a.sheet_title.localeCompare(b.sheet_title, 'en', { numeric: true }));

const out = [];
let done = 0;
for (const [i, f] of order.entries()) {
  const jpg = path.join(DATA, 'posters', `${f.id}.jpg`);
  const p = path.join(OUT_P, `${f.id}.webp`), t = path.join(OUT_T, `${f.id}.webp`);
  // the full-size jpg only exists where it was downloaded; CI has just the committed WebP
  const src = (await exists(jpg)) ? jpg : (await exists(p)) ? p : null;
  const has = !!src;
  if (has && !(await exists(p))) await sharp(src).resize(342).webp({ quality: 80 }).toFile(p);
  if (has && !(await exists(t))) await sharp(src).resize(180).webp({ quality: 70 }).toFile(t);
  const kept = previous.get(f.id);
  const c = kept ? null : has ? await signature(src) : { h: 32, s: 0.25, l: 0.45, muted: true };

  let slug = `${slugify(f.title)}-${f.year ?? ''}`.replace(/-$/, '');
  while (slugs.has(slug)) slug += '-x';
  slugs.add(slug);

  out.push({
    ...f,
    no: i + 1,
    slug,
    poster: has ? `/img/p/${f.id}.webp` : null,
    thumb: has ? `/img/t/${f.id}.webp` : null,
    color: kept ?? {
      // ambient light behind the poster
      glow: hsl(c.h, Math.min(c.s, 0.75), 0.42),
      // rubber-stamp ink: dark and saturated so it reads on ivory paper
      ink: hsl(c.h, c.muted ? 0.35 : Math.max(0.45, Math.min(c.s, 0.8)), 0.33),
      hue: Math.round(c.h),
    },
  });
  if (++done % 100 === 0) console.log(`  ${done}/${order.length}`);
}

await fs.writeFile(path.join(SITE, 'src/data/films.json'), JSON.stringify(out));
// the API needs to know what is already watched: tmdb id -> page slug
await fs.writeFile(path.join(SITE, 'functions/api/_collection.json'),
  JSON.stringify(Object.fromEntries(out.map((f) => [f.id, f.slug]))));
console.log(`${out.length} films -> src/data/films.json`);
