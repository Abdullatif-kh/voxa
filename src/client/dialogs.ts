import { el, t } from './dom';

/** Opens a small window and waits for the answer. Resolves to null when the person closes it. */
export function open<T>(build: (done: (value: T | null) => void) => Node[], look = 'dialog'): Promise<T | null> {
  return new Promise((resolve) => {
    const dialog = el('dialog', { class: look });
    const done = (value: T | null) => {
      dialog.close();
      dialog.remove();
      resolve(value);
    };
    dialog.append(...build(done));
    dialog.addEventListener('cancel', () => done(null));
    dialog.addEventListener('click', (e) => { if (e.target === dialog) done(null); });
    document.querySelectorAll<HTMLDetailsElement>('details.menu[open]').forEach((d) => (d.open = false));
    document.body.append(dialog);
    dialog.showModal();
    (dialog.querySelector<HTMLElement>('[autofocus]') ?? dialog.querySelector<HTMLElement>('input, .btn'))?.focus();
  });
}

export const buttons = (main: HTMLElement | null, done: (value: null) => void) => {
  const cancel = el('button', { type: 'button', class: 'btn btn-quiet' }, t('Cancel', 'إلغاء'));
  if (!main) cancel.classList.add('flex-1');
  cancel.addEventListener('click', () => done(null));
  return el('div', { class: 'mt-6 flex gap-3' }, ...(main ? [main] : []), cancel);
};

export function confirmDialog(title: string, text: string, action: string): Promise<true | null> {
  return open<true>((done) => {
    const yes = el('button', { type: 'button', class: 'btn btn-ink flex-1' }, action);
    yes.addEventListener('click', () => done(true));
    const row = buttons(yes, done);
    row.lastElementChild!.setAttribute('autofocus', ''); // pressing Enter by mistake changes nothing
    return [el('h2', { class: 'text-2xl' }, title), el('p', { class: 'mt-3 text-muted' }, text), row];
  });
}

export function ask(title: string, value: string, max: number): Promise<string | null> {
  return open<string>((done) => {
    const input = el('input', { class: 'input mt-4', maxlength: String(max), required: '', 'aria-label': title });
    input.value = value;
    const form = el('form', {}, el('h2', { class: 'text-2xl' }, title), input, buttons(el('button', { class: 'btn btn-main flex-1' }, t('Save', 'حفظ')), done));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (input.value.trim()) done(input.value.trim());
    });
    return [form];
  });
}
