import { api, ApiError, el, t } from './dom';

/** Opens a small window and waits for the answer. Resolves to null when the person closes it. */
function open<T>(build: (done: (value: T | null) => void) => Node[]): Promise<T | null> {
  return new Promise((resolve) => {
    const dialog = el('dialog', { class: 'dialog' });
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
    dialog.querySelector<HTMLElement>('input, .btn')?.focus();
  });
}

const buttons = (main: HTMLElement, done: (value: null) => void) => {
  const cancel = el('button', { type: 'button', class: 'btn btn-quiet' }, t('Cancel', 'إلغاء'));
  cancel.addEventListener('click', () => done(null));
  return el('div', { class: 'mt-6 flex gap-3' }, main, cancel);
};

export function confirmDialog(title: string, text: string, action: string): Promise<true | null> {
  return open<true>((done) => {
    const yes = el('button', { type: 'button', class: 'btn btn-ink flex-1' }, action);
    yes.addEventListener('click', () => done(true));
    return [el('h2', { class: 'text-2xl' }, title), el('p', { class: 'mt-3 text-muted' }, text), buttons(yes, done)];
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

/** Finds a patient file by number. It always says whether the number is new or already in use. */
export function askPatient(): Promise<string | null> {
  return open<string>((done) => {
    const input = el('input', { class: 'input mt-4', maxlength: '40', required: '', autocomplete: 'off', dir: 'ltr', 'aria-label': t('File number', 'رقم الملف'), placeholder: 'P-1042' });
    const list = el('div', { class: 'mt-2 grid' });
    const go = el('button', { class: 'btn btn-main flex-1' }, t('Continue', 'متابعة'));
    const wrong = el('p', { class: 'error mt-3', role: 'alert', hidden: '' }, t('Use letters, numbers, dots and dashes only.', 'استخدم الحروف والأرقام والنقاط والشرطات فقط.'));
    go.disabled = true;
    let ticket = 0;
    const scans = (n: number) => (n === 0 ? t('no scans', 'بدون أشعة') : n === 1 ? t('1 scan', 'أشعة واحدة') : t(`${n} scans`, `${n} أشعات`));
    const search = async () => {
      const mine = ++ticket;
      const text = input.value.trim();
      const bad = text !== '' && !/^[\p{L}\p{N}._/-]+$/u.test(text);
      wrong.hidden = !bad;
      go.disabled = true;
      const found = await api<{ code: string; scans: number }[]>('GET', `/api/patients?q=${encodeURIComponent(text)}`).catch((e) => { if (e instanceof ApiError) return []; throw e; });
      if (mine !== ticket) return;
      list.replaceChildren(...found.map((p) => {
        const row = el('button', { type: 'button', class: 'side-link justify-between text-start' }, el('bdi', { class: 'font-medium' }, p.code), el('span', { class: 'text-sm text-muted' }, scans(p.scans)));
        row.addEventListener('click', () => done(p.code));
        return row;
      }));
      const exact = found.find((p) => p.code.toLowerCase() === text.toLowerCase());
      go.disabled = !text || bad;
      go.textContent = !text ? t('Continue', 'متابعة') : exact ? t(`Add to file ${exact.code}`, `أضف إلى الملف ${exact.code}`) : t('Create a new file', 'أنشئ ملفًا جديدًا');
    };
    input.addEventListener('input', () => void search());
    void search();
    const form = el('form', {}, el('h2', { class: 'text-2xl' }, t('Whose scan is this?', 'لمن هذه الأشعة؟')), el('p', { class: 'mt-2 text-muted' }, t('Type the file number, not the name.', 'اكتب رقم الملف، وليس الاسم.')), input, wrong, list, buttons(go, done));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!go.disabled) done(input.value.trim());
    });
    return [form];
  });
}
