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

export interface PatientFile { id?: string; code: string; name: string }
export const CODE = /^[\p{L}\p{N}._/-]{1,40}$/u;
/** True when the hospital chose to know its health files by name. */
export const byName = () => document.querySelector<HTMLElement>('[data-files-by]')?.dataset.filesBy === 'name';
export const labelOfFile = (file: PatientFile) => file.name || file.code;

/** Finds a health file, or makes a new one. Two people with the same name stay two files: only pressing a file opens it. */
export function askPatient(save: (file: { code?: string; name?: string }) => Promise<PatientFile>): Promise<PatientFile | null> {
  const names = byName();
  return open<PatientFile>((done) => {
    const input = el('input', { class: 'input mt-4', maxlength: names ? '80' : '40', required: '', autocomplete: 'off', dir: names ? 'auto' : 'ltr', 'aria-label': names ? t('Name', 'الاسم') : t('File number', 'رقم الملف'), placeholder: names ? t('Name or file number', 'الاسم أو رقم الملف') : 'P-1042' });
    const number = el('input', { class: 'input', maxlength: '40', autocomplete: 'off', dir: 'ltr' });
    const numberField = el('label', { class: 'field mt-4', hidden: '' }, el('span', {}, t('File number, if there is one', 'رقم الملف، إن وُجد')), number);
    const list = el('div', { class: 'mt-2 grid' });
    const go = el('button', { class: 'btn btn-main flex-1' }, t('Continue', 'متابعة'));
    const wrong = el('p', { class: 'error mt-3', role: 'alert', hidden: '' });
    const say = (text: string) => { wrong.textContent = text; wrong.hidden = !text; };
    const RULE = t('Use letters, numbers, dots and dashes only.', 'استخدم الحروف والأرقام والنقاط والشرطات فقط.');
    go.disabled = true;
    let ticket = 0;
    let exact: PatientFile | undefined;
    const finish = (button: HTMLButtonElement, file: { code?: string; name?: string }) => {
      button.disabled = true;
      say('');
      save(file).then(done, (error: unknown) => {
        button.disabled = false;
        if (!(error instanceof ApiError)) console.error(error);
        say(error instanceof ApiError ? error.message : t('Something went wrong. Please try again.', 'حدث خطأ. حاول مرة أخرى.'));
      });
    };
    const scans = (n: number) => (n === 0 ? t('no scans', 'بدون أشعة') : n === 1 ? t('1 scan', 'أشعة واحدة') : t(`${n} scans`, `${n} أشعات`));
    const search = async () => {
      const mine = ++ticket;
      const text = input.value.trim();
      const bad = text !== '' && (names ? text.length < 2 : !CODE.test(text));
      say(bad && !names ? RULE : '');
      go.disabled = true;
      const found = await api<(PatientFile & { scans: number })[]>('GET', `/api/patients?q=${encodeURIComponent(text)}`).catch((e) => { if (e instanceof ApiError) return []; throw e; });
      if (mine !== ticket) return;
      list.replaceChildren(...found.map((p) => {
        const row = el('button', { type: 'button', class: 'side-link justify-between text-start' },
          el('span', { class: 'min-w-0 truncate' }, el('bdi', { class: 'font-medium' }, labelOfFile(p)), ...(p.name ? [' ', el('bdi', { class: 'text-sm text-muted' }, p.code)] : [])), el('span', { class: 'shrink-0 text-sm text-muted' }, scans(p.scans)));
        row.addEventListener('click', () => finish(row, { code: p.code }));
        return row;
      }));
      exact = found.find((p) => p.code.toLowerCase() === text.toLowerCase());
      numberField.hidden = !names || !text || Boolean(exact);
      go.disabled = !text || bad;
      go.textContent = !text ? t('Continue', 'متابعة') : exact ? t(`Add to file ${exact.code}`, `أضف إلى الملف ${exact.code}`) : t('Create a new file', 'أنشئ ملفًا جديدًا');
    };
    input.addEventListener('input', () => void search());
    void search();
    const form = el('form', {}, el('h2', { class: 'text-2xl' }, t('Whose scan is this?', 'لمن هذه الأشعة؟')), ...(names ? [] : [el('p', { class: 'mt-2 text-muted' }, t('Type the file number.', 'اكتب رقم الملف.'))]), input, wrong, list, numberField, buttons(go, done));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (go.disabled) return;
      if (exact) return finish(go, { code: exact.code });
      const [text, code] = [input.value.trim(), number.value.trim()];
      if (!names) return finish(go, { code: text });
      if (code && !CODE.test(code)) return say(RULE);
      finish(go, { name: text, ...(code ? { code } : {}) });
    });
    return [form];
  });
}
