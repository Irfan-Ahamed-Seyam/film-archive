// The ticket stub: markup, its arrival animation, and the copy-link button.
import { gsap } from 'gsap';
import { esc } from './api';
import { ticketUrl, type Ticket } from './tickets';
import { reduced } from './global';

const date = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** Markup for one ticket stub. */
export function stubHtml(t: Ticket) {
  const step = { suggested: 0, watchlist: 1, watched: 2, removed: 0 }[t.status];
  const stops = [
    ['Suggested', date(t.suggested_at)],
    ['On the watchlist', step >= 1 ? date(t.status_at) : ''],
    ['Watched', step >= 2 ? 'with your name on it' : ''],
  ];
  const url = `${location.origin}${ticketUrl(t.code)}`;
  const others = t.count - 1;
  return `<article class="stub ${t.status === 'removed' ? 'removed' : ''}" data-step="${step}">
    <div class="stub-main">
      ${t.poster ? `<img src="${esc(t.poster)}" alt="">` : '<span class="noimg"></span>'}
      <div>
        <span class="stub-kicker">${t.kind === 'recommend' ? 'Suggested film' : 'Seconded film'}</span>
        <h2>${esc(t.title)}</h2><span class="y">${t.year ?? ''}</span>
        <p class="who">${t.name ? `by <b>${esc(t.name)}</b>` : 'by an anonymous visitor'}${others > 0 ? ` · ${others} other${others > 1 ? 's' : ''} want it too` : ''}</p>
      </div>
    </div>
    <div class="stub-side"><span class="admit">Admit<br>one</span><span class="no">Nº ${esc(t.code.split('-')[0])}</span><small>${esc(t.code)}</small></div>
    <div class="journey">
      <span class="bar"></span>
      ${stops.map(([label, when], i) => `<div class="step ${i <= step && t.status !== 'removed' ? 'done' : ''}"><span class="dot"></span><b>${label}</b><span>${when}</span></div>`).join('')}
    </div>
    <div class="stub-foot">
      ${t.status === 'watched' && t.slug ? `<a href="/film/${esc(t.slug)}/">See its index card, your name is on it →</a>`
        : t.status === 'removed' ? '<span>This suggestion is no longer on the board.</span>'
        : `<span class="link">Keep this link to follow it: ${esc(url)}</span>`}
      ${t.status === 'removed' || t.status === 'watched' ? '' : `<button class="copy" type="button" data-url="${esc(url)}">Copy link</button>`}
    </div>
  </article>`;
}

export function animateStub(root: HTMLElement) {
  const stub = root.querySelector<HTMLElement>('.stub');
  if (!stub) return;
  const step = +stub.dataset.step!;
  const bar = stub.querySelector<HTMLElement>('.bar')!;
  const full = `calc((100% - 52px) * ${step / 3})`;
  if (reduced()) { bar.style.width = full; return; }
  gsap.timeline()
    .from(stub, { y: 50, rotation: -2, opacity: 0, duration: .7, ease: 'power3.out' })
    .to(bar, { width: full, duration: .9, ease: 'power2.inOut' }, '-=.1')
    .from(stub.querySelectorAll('.step.done .dot'), { scale: 0, duration: .3, stagger: .25, ease: 'back.out(2)' }, '<');
}

// one listener for every "Copy link" button
document.addEventListener('click', async (e) => {
  const b = (e.target as HTMLElement).closest('.copy') as HTMLButtonElement | null;
  if (!b) return;
  try { await navigator.clipboard.writeText(b.dataset.url!); b.textContent = 'Copied ✓'; } catch { b.textContent = 'Copy failed'; }
});
