/** Choices that are all in sight, so one press is enough. */
import { BEST_FOR, versionOf } from '~/lib/labels';
import type { Choice } from '~/lib/recommend';
import { el, t } from './dom';

export interface Option { value: string; name: string; tip?: string }

/** One group of buttons where one is pressed. */
export function chips(host: HTMLElement, options: Option[], value: string, picked: (value: string) => void): void {
  host.classList.add('choices');
  host.replaceChildren(...options.map((o) => {
    const button = el('button', { type: 'button', class: 'choice', 'aria-pressed': String(o.value === value), 'data-value': o.value }, o.name);
    button.addEventListener('click', () => picked(o.value));
    return button;
  }));
}

/** The models for a scan, by name. What each is best for, and what it needs, appears on hover. After a press it is written
 *  below on a touch screen, where nothing can hover. */
export class ModelPicker {
  value = '';
  private choices: Choice[] = [];
  private asked = '';
  private row = el('div', { class: 'choices', role: 'group', 'aria-label': t('Models', 'النماذج') });
  private note = el('p', { class: 'choice-note', 'aria-live': 'polite', hidden: '' });

  constructor(host: HTMLElement, private picked: (value: string) => void = () => {}) {
    host.replaceChildren(this.row, this.note);
  }

  set(choices: Choice[], value = choices.find((c) => c.state === 'recommended')?.value ?? choices.find((c) => c.state !== 'no')?.value ?? ''): void {
    this.choices = choices;
    this.value = value;
    this.asked = value;
    this.draw();
  }

  private about(c: Choice): string {
    return [
      BEST_FOR[c.name] && !c.value.endsWith('|reference') && t(BEST_FOR[c.name]!),
      c.text && t(versionOf(c.text)),
      c.why && t(c.why),
      c.needs && c.state !== 'no' && t(`Needs: ${c.needs[0]}`, `يحتاج: ${c.needs[1]}`),
      c.reader && t('Runs on this computer. The scan is not sent to a model server.', 'يشتغل على جهازك، والأشعة ما تنرسل لأي سيرفر نموذج.'),
    ].filter(Boolean).join('\n');
  }

  private draw(): void {
    this.row.replaceChildren(...this.choices.map((c) => {
      const name = [c.name, t(versionOf(c.version))].filter(Boolean).join(t(', ', '، '));
      const off = c.state === 'no';
      const button = el('button', { type: 'button', class: 'choice', 'aria-pressed': String(!off && c.value === this.value), 'data-value': c.value, 'data-tip': name, 'data-tip-text': this.about(c), ...(off ? { 'aria-disabled': 'true' } : {}) },
        el('span', {}, el('bdi', {}, c.name), ...(c.version ? [t(', ', '، '), el('bdi', {}, t(versionOf(c.version)))] : [])), ...(c.state === 'recommended' ? [el('span', { class: 'model-badge' }, t('Recommended', 'موصى به'))] : []));
      button.addEventListener('click', () => {
        this.asked = c.value;
        if (!off) this.value = c.value;
        this.draw();
        this.row.querySelector<HTMLElement>(`[data-value="${CSS.escape(c.value)}"]`)?.focus({ preventScroll: true });
        if (!off) this.picked(c.value);
      });
      return button;
    }));
    const now = this.choices.find((c) => c.value === this.asked);
    this.note.textContent = now ? this.about(now) : '';
    this.note.hidden = !now;
    this.note.classList.toggle('is-touch-only', now?.state !== 'no');
  }
}
