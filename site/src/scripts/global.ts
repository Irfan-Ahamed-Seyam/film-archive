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
  // (No clean-up on page-load: it ran before the browser captured the new page, which
  // stripped the name from the collection poster and killed the morph on the way back.
  // Every click and every return clears stale names before naming one, so one is never two.)
}

// The running head: like the top line of a printed page, it names where you are.
// On the home page that is the section in view; elsewhere the page's title.
const HOME_SECTIONS: [string, string][] = [['boxsets', 'Box Sets'], ['collection', 'The Collection']];
function runningHead(nav: HTMLElement) {
  const head = nav.querySelector<HTMLElement>('.runhead');
  if (!head) return;
  let text = '', section = '';
  if (document.getElementById('collection')) {
    for (const [id, name] of HOME_SECTIONS) {
      const el = document.getElementById(id);
      if (el && el.getBoundingClientRect().top < innerHeight * .35) { text = name; section = id; }
    }
    text ||= 'Movies I’ve watched';
    nav.querySelectorAll<HTMLAnchorElement>('a[href^="/#"]').forEach((a) => {
      if (a.hash === '#' + section) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current');
    });
  } else {
    text = document.querySelector('main h1')?.textContent?.trim() ?? '';
  }
  if (head.textContent !== text) head.textContent = text;
  // on a phone the links scroll sideways: keep the current one in view
  const links = nav.querySelector<HTMLElement>('nav.links');
  const current = links?.querySelector<HTMLElement>('a[aria-current]:not(.nav-cta)');
  if (links && current && links.scrollWidth > links.clientWidth && current.dataset.shown !== '1') {
    links.querySelectorAll<HTMLElement>('a').forEach((x) => delete x.dataset.shown);
    current.dataset.shown = '1';
    links.scrollTo({ left: current.offsetLeft - links.clientWidth / 2 + current.offsetWidth / 2 });
  }
  if (links && !links.dataset.fade) {   // fade the left edge only once the row has been scrolled
    links.dataset.fade = '1';
    const fade = () => links.classList.toggle('scrolled', links.scrollLeft > 4);
    links.addEventListener('scroll', fade, { passive: true }); fade();
  }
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
    if (nav.classList.contains('stuck')) runningHead(nav);
  };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  document.addEventListener('astro:page-load', () => { lastY = scrollY; update(); });
}

export function initGlobal() {
  initStickyNav();
  initTilt();
  initMorph();
  document.addEventListener('astro:after-swap', () => { (window as any).__navigated = true; });
  // was this navigation Back/Forward? (the collection uses it to return you to your poster)
  document.addEventListener('astro:before-preparation', (e: any) => { (window as any).__traverse = e.navigationType === 'traverse'; });
  document.addEventListener('astro:page-load', () => {
    const g = document.querySelector('meta[name="page-glow"]')?.getAttribute('content');
    if (g) setGlow(g);
    checkNews();
  });
}
