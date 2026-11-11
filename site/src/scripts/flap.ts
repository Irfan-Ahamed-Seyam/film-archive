// Split-flap (Solari) board: tiles that roll through a character drum and flip,
// like an old railway departure board.
import { gsap } from 'gsap';

const DRUM = " ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789:'&-.,!?";
const norm = (s: string) =>
  s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[–—]/g, '-')
    .split('').map((c) => (DRUM.includes(c) ? c : ' ')).join('');

class Tile {
  el: HTMLElement;
  cur = ' ';
  private part: Record<'top' | 'bottom' | 'leafTop' | 'leafBottom', HTMLElement>;

  constructor(parent: HTMLElement) {
    this.el = document.createElement('span');
    this.el.className = 'flap';
    const mk = (cls: string) => {
      const s = document.createElement('span'); s.className = cls; s.append(document.createElement('b'));
      this.el.append(s); return s;
    };
    this.part = { top: mk('top'), bottom: mk('bottom'), leafTop: mk('leaf-top'), leafBottom: mk('leaf-bottom') };
    parent.append(this.el);
  }
  private put(k: keyof Tile['part'], c: string) { this.part[k].firstElementChild!.textContent = c; }
  set(c: string) { (Object.keys(this.part) as (keyof Tile['part'])[]).forEach((k) => this.put(k, c)); this.cur = c; }

  async roll(to: string, instant: boolean) {
    if (instant) { this.set(to); return; }
    if (to === this.cur) return;
    const from = DRUM.indexOf(this.cur), target = DRUM.indexOf(to);
    const dist = (target - from + DRUM.length) % DRUM.length;
    // a real drum passes every letter in between; long trips are shortened to a quick shuffle
    const path: string[] = [];
    if (dist > 8) for (let k = 0; k < 5; k++) path.push(DRUM[1 + Math.floor(Math.random() * (DRUM.length - 1))]);
    else for (let k = 1; k < dist; k++) path.push(DRUM[(from + k) % DRUM.length]);
    path.push(to);
    for (const c of path) await this.flip(c);
  }
  private flip(next: string) {
    return new Promise<void>((done) => {
      const prev = this.cur;
      this.put('top', next); this.put('leafTop', prev); this.put('bottom', prev); this.put('leafBottom', next);
      const { leafTop, leafBottom } = this.part;
      gsap.timeline({ onComplete: () => { this.set(next); gsap.set([leafTop, leafBottom], { clearProps: 'transform' }); done(); } })
        .fromTo(leafTop, { rotationX: 0 }, { rotationX: -90, duration: .04, ease: 'power1.in' })
        .fromTo(leafBottom, { rotationX: 90 }, { rotationX: 0, duration: .05, ease: 'power1.out' });
    });
  }
}

export class Board {
  private rows: { tiles: Tile[] }[];
  constructor(rowEls: HTMLElement[], private instant = false) {
    this.rows = rowEls.map((r) => {
      r.innerHTML = '';
      const tiles = Array.from({ length: +(r.dataset.len || 16) }, () => new Tile(r));
      tiles.forEach((t) => t.set(' '));
      return { tiles };
    });
  }
  get widths() { return this.rows.map((r) => r.tiles.length); }

  /** Show one line per row, centred. Tiles start a few ms apart, like a real board. */
  show(lines: string[]) {
    return Promise.all(this.rows.map((row, ri) => {
      const n = row.tiles.length;
      const text = norm(lines[ri] ?? '').slice(0, n);
      const left = Math.floor((n - text.length) / 2);
      const padded = (' '.repeat(left) + text).padEnd(n, ' ');
      return Promise.all(row.tiles.map((t, i) =>
        new Promise<void>((res) => setTimeout(() => t.roll(padded[i], this.instant).then(res), this.instant ? 0 : i * 22 + ri * 60))));
    }));
  }
}

/** Break a title into at most `rows` lines of `width` characters, on word boundaries. */
export function wrap(title: string, width: number, rows: number): string[] | null {
  const words = norm(title).split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if (w.length > width) return null;
    if (!cur) cur = w;
    else if ((cur + ' ' + w).length <= width) cur += ' ' + w;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  if (lines.length > rows) return null;
  // short titles sit on the lowest rows, next to the year
  return [...Array(rows - lines.length).fill(''), ...lines];
}
