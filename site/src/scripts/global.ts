// Behaviour shared by every page: frame tilt and the poster morph.
// (setGlow is a no-op in the paper design: there is no ambient light layer.)
import { gsap } from 'gsap';
import { checkNews } from './tickets';

// true once the visitor has moved between pages inside the site
export const navigated = () => !!(window as any).__navigated;

export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function setGlow(color: string | null | undefined) {
  const amb = document.getElementById('ambient');
  if (amb && color) amb.style.backgroundColor = color;
}

// 3D tilt + glare that follows the cursor, via event delegation (one listener for all frames)
function initTilt() {
  if (reduced() || !matchMedia('(hover: hover)').matches) return;
  let active: HTMLElement | null = null;

  document.addEventListener('pointermove', (e) => {
    const piece = (e.target as HTMLElement).closest?.('.piece') as HTMLElement | null;
    if (piece !== active) {
      if (active) leave(active);
      active = piece;
      if (piece) setGlow(piece.dataset.glow);
    }
    if (!piece) return;
    const frame = piece.querySelector('.frame') as HTMLElement;
    const r = frame.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    gsap.to(frame, { rotationY: (x - .5) * 14, rotationX: (.5 - y) * 12, y: -6, scale: 1.02,
      duration: .5, ease: 'power3.out', overwrite: 'auto' });
    frame.style.setProperty('--gx', `${x * 100}%`);
    frame.style.setProperty('--gy', `${y * 100}%`);
  }, { passive: true });

  function leave(piece: HTMLElement) {
    const frame = piece.querySelector('.frame');
    if (frame) gsap.to(frame, { rotationY: 0, rotationX: 0, y: 0, scale: 1, duration: .9, ease: 'elastic.out(1, .6)', overwrite: 'auto' });
  }
}

// The poster morph. Only ONE element per page may carry the transition name,
// so it is assigned at the moment of navigation instead of to every poster.
function initMorph() {
  let fromClick = false;
  const clear = (root: Document) =>
    root.querySelectorAll<HTMLElement>('[data-film]').forEach((el) => { el.style.viewTransitionName = ''; });

  document.addEventListener('click', (e) => {
    const link = (e.target as HTMLElement).closest?.('a.piece, a.wall-item') as HTMLElement | null;
    if (!link || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const el = link.querySelector<HTMLElement>('.frame, img[data-film]');
    if (!el) return;
    clear(document);
    el.style.viewTransitionName = 'poster';
    fromClick = true;
  }, true);

  // going back (or via "Return to the collection"): fly the poster home to its slot
  document.addEventListener('astro:before-swap', (e: any) => {
    const wasClick = fromClick; fromClick = false;
    if (wasClick) return;
    const id = document.querySelector<HTMLElement>('.lone .frame')?.dataset.film;
    if (!id) return;
    const target = e.newDocument.querySelector(`.grid .frame[data-film="${id}"], .related .frame[data-film="${id}"]`) as HTMLElement | null;
    if (!target) return;
    clear(e.newDocument);
    target.style.viewTransitionName = 'poster';
  });
  // names are only needed during the transition
  document.addEventListener('astro:page-load', () => {
    document.querySelectorAll<HTMLElement>('a [data-film]').forEach((el) => { el.style.viewTransitionName = ''; });
  });
}

// The nav follows you: once you have scrolled down, scrolling back up slides it in
// at the top of the screen; scrolling down tucks it away again.
function initStickyNav() {
  let lastY = scrollY, ticking = false;
  const update = () => {
    ticking = false;
    const nav = document.querySelector<HTMLElement>('header.top');
    if (!nav) return;
    const y = scrollY, dy = y - lastY;
    if (y < 10) nav.classList.remove('stuck', 'show');
    else if (y > 320 || nav.classList.contains('stuck')) {
      nav.classList.add('stuck');
      if (dy < -4) nav.classList.add('show');
      else if (dy > 4) nav.classList.remove('show');
    }
    if (Math.abs(dy) > 4 || y < 10) lastY = y;
  };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  document.addEventListener('astro:page-load', () => { lastY = scrollY; update(); });
}

export function initGlobal() {
  initStickyNav();
  initTilt();
  initMorph();
  document.addEventListener('astro:after-swap', () => { (window as any).__navigated = true; });
  document.addEventListener('astro:page-load', () => {
    const g = document.querySelector('meta[name="page-glow"]')?.getAttribute('content');
    if (g) setGlow(g);
    checkNews();
  });
}
