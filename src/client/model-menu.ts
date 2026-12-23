import type { Choice } from '~/lib/recommend';
import { versionOf } from '~/lib/labels';
import { el, t } from './dom';

const svg = (path: string, extra = '') => {
  const box = document.createElement('span');
  box.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true" class="shrink-0 ${extra}"><path d="${path}"/></svg>`;
  return box.firstElementChild!;
};

/** One button that names the chosen model, and a list that opens from it. */
export class ModelMenu {
  value = '';
  private choices: (Choice & { done?: boolean })[] = [];
  private button = el('button', { type: 'button', class: 'model-button', 'aria-haspopup': 'true', 'aria-expanded': 'false' });
  private list = el('div', { class: 'model-list', role: 'group', 'aria-label': t('Models', 'النماذج'), hidden: '' });

  constructor(private host: HTMLElement, private picked: (value: string) => void = () => {}, private placeholder = t('Choose a model', 'اختر نموذجًا')) {
    host.classList.add('model-menu');
    host.replaceChildren(this.button, this.list);
    this.button.addEventListener('click', () => this.toggle(this.list.hidden));
    document.addEventListener('pointerdown', (e) => { if (!host.contains(e.target as Node)) this.toggle(false); });
    host.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !this.list.hidden) { e.stopPropagation(); this.toggle(false); this.button.focus(); }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      if (this.list.hidden) return this.toggle(true);
      const rows = [...this.list.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
      const at = rows.indexOf(document.activeElement as HTMLButtonElement);
      rows[(at + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length]?.focus();
    });
  }

  /** `done` holds the choices that already gave an opinion. */
  set(choices: Choice[], value = choices.find((c) => c.state === 'recommended')?.value ?? choices.find((c) => c.state !== 'no')?.value ?? '', done: string[] = []): void {
    this.choices = choices.map((c) => ({ ...c, version: t(versionOf(c.version)), text: t(versionOf(c.text)), done: done.includes(c.value) }));
    this.value = value;
    this.draw();
  }

  private toggle(open: boolean): void {
    this.list.hidden = !open;
    this.button.setAttribute('aria-expanded', String(open));
    if (!open) return;
    // Opens towards the side with more room, and never longer than that room.
    const at = this.button.getBoundingClientRect();
    const [above, below] = [at.top - 12, innerHeight - at.bottom - 12];
    const up = below < 340 && above > below;
    this.host.classList.toggle('opens-up', up);
    this.list.style.maxBlockSize = `${Math.min(460, Math.max(180, up ? above : below))}px`;
    (this.list.querySelector<HTMLElement>('[aria-pressed="true"]') ?? this.list.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true });
  }

  private draw(): void {
    const now = this.choices.find((c) => c.value === this.value);
    this.button.replaceChildren(
      el('span', { class: 'min-w-0 truncate' }, now ? [now.name, now.version].filter(Boolean).join(t(', ', '، ')) : this.placeholder),
      ...(now?.state === 'recommended' ? [el('span', { class: 'model-badge max-sm:hidden' }, t('Recommended', 'موصى به'))] : []),
      svg('M6 9l6 6 6-6'),
    );
    this.list.replaceChildren(...this.choices.map((c) => {
      const row = el('button', { type: 'button', class: 'model-row', 'aria-pressed': String(c.value === this.value) },
        el('span', { class: 'min-w-0 flex-1' },
          el('span', { class: 'flex flex-wrap items-center gap-x-2.5 gap-y-1 font-medium' }, el('span', {}, [c.name, c.version].filter(Boolean).join(t(', ', '، '))), ...(c.state === 'recommended' ? [el('span', { class: 'model-badge' }, t('Recommended', 'موصى به'))] : []), ...(c.done ? [el('span', { class: 'text-sm font-normal text-muted' }, t('Already asked', 'سُئل من قبل'))] : [])),
          ...(c.text && c.state !== 'no' ? [el('span', { class: 'block text-sm text-muted' }, c.text)] : []),
          ...(c.why ? [el('span', { class: `model-why is-${c.state}` }, t(c.why))] : []),
        ),
        svg('M4 12.5l5.5 5.5L20 7', 'model-check'));
      row.disabled = c.state === 'no';
      row.addEventListener('click', () => { this.value = c.value; this.toggle(false); this.draw(); this.button.focus({ preventScroll: true }); this.picked(c.value); });
      return row;
    }));
  }
}
