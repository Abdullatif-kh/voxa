/** One small note for every tool: its name, what it does, and its key. Shown on hover and on keyboard focus. */
import { el } from './dom';

const tip = el('div', { class: 'tip', role: 'tooltip', id: 'tip', hidden: '' });
let timer = 0;
let shown: Element | null = null;

function show(target: HTMLElement): void {
  const { tip: name = '', tipText, tipKey } = target.dataset;
  tip.replaceChildren(
    el('p', { class: 'tip-name' }, el('span', {}, name), ...(tipKey ? [el('kbd', { dir: 'ltr' }, tipKey)] : [])),
    ...(tipText ? [el('p', { class: 'tip-text' }, tipText)] : []),
  );
  // An open dialog covers the page, so the note goes inside it.
  (target.closest('dialog') ?? document.body).append(tip);
  tip.hidden = false;
  shown = target;
  const at = target.getBoundingClientRect();
  const { offsetWidth: w, offsetHeight: h } = tip;
  const x = Math.max(8, Math.min(innerWidth - w - 8, at.left + at.width / 2 - w / 2));
  const below = at.bottom + 8 + h < innerHeight;
  tip.style.translate = `${Math.round(x)}px ${Math.round(below ? at.bottom + 8 : at.top - h - 8)}px`;
}

export function hideTip(): void {
  clearTimeout(timer);
  tip.hidden = true;
  shown = null;
}

const find = (e: Event) => (e.target instanceof Element ? e.target.closest<HTMLElement>('[data-tip]') : null);

document.addEventListener('pointerover', (e) => {
  if (e.pointerType !== 'mouse') return;
  const target = find(e);
  if (target === shown) return;
  const open = !tip.hidden; // moving from one tool to the next shows the next note at once
  hideTip();
  if (target) timer = window.setTimeout(() => show(target), open ? 40 : 280);
});
document.addEventListener('focusin', (e) => {
  const target = find(e);
  if (target?.matches(':focus-visible')) show(target);
});
document.addEventListener('focusout', hideTip);
document.addEventListener('pointerdown', hideTip);
document.addEventListener('scroll', hideTip, { capture: true, passive: true });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideTip(); });
