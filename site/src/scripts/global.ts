// Behaviour shared by every page: ambient poster light, frame tilt, projector flicker.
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

// a warm light leak + brief flicker whenever a new page is projected
function flicker() {
  if (reduced()) return;
  const leak = document.getElementById('leak');
  if (!leak) return;
  gsap.timeline()
    .set(leak, { autoAlpha: 0 })
    .to(leak, { autoAlpha: .45, duration: .07 })
    .to(leak, { autoAlpha: .12, duration: .05 })
    .to(leak, { autoAlpha: .3, duration: .06 })
    .to(leak, { autoAlpha: 0, duration: .7, ease: 'power2.out' });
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

export function initGlobal() {
  initTilt();
  initMorph();
  document.addEventListener('astro:after-swap', () => { (window as any).__navigated = true; flicker(); });
  document.addEventListener('astro:page-load', () => {
    const g = document.querySelector('meta[name="page-glow"]')?.getAttribute('content');
    if (g) setGlow(g);
    checkNews();
  });
}
