/** Choosing a health file, and adding or changing one. Doctors choose. Only the hospital adds and changes. */
import { scansText } from '~/lib/words';
import { api, ApiError, el, t } from './dom';
import { buttons, open } from './dialogs';

export interface PatientFile { id: string; code: string; name: string }
export const labelOfFile = (file: { code: string; name: string }) => file.name || file.code;

const frame = () => document.querySelector<HTMLElement>('[data-names]')?.dataset;
/** True when the hospital chose to know its health files by name. */
const byName = () => frame()?.names === 'yes';
export const isAdmin = () => frame()?.admin === 'yes';

const CODE = /^[\p{L}\p{N}._/-]{1,40}$/u;
const fail = (error: unknown) => {
  if (!(error instanceof ApiError)) console.error(error);
  return error instanceof ApiError ? error.message : t('Something went wrong. Please try again.', 'صار خطأ. جرب مرة ثانية.');
};

/** A search box and the files that match. Pressing a file chooses it. */
export function peopleList(host: HTMLElement, pick: (file: PatientFile) => Promise<unknown> | void): void {
  const names = byName();
  const label = names ? t('Name or file number', 'الاسم أو رقم الملف') : t('File number', 'رقم الملف');
  const input = el('input', { class: 'input', type: 'search', maxlength: '40', autocomplete: 'off', dir: names ? 'auto' : 'ltr', placeholder: t('Search', 'ابحث'), 'aria-label': label });
  const list = el('ul', { class: 'mt-3 grid gap-2', 'aria-live': 'polite' });
  const wrong = el('p', { class: 'error mt-3', role: 'alert', hidden: '' });
  const say = (text: string) => { wrong.textContent = text; wrong.hidden = !text; };
  const choose = (file: PatientFile) => { say(''); void Promise.resolve(pick(file)).catch((e: unknown) => say(fail(e))); };
  let ticket = 0;
  const search = async () => {
    const mine = ++ticket;
    const text = input.value.trim();
    const found = await api<(PatientFile & { scans: number })[]>('GET', `/api/patients?q=${encodeURIComponent(text)}`).catch((e: unknown) => { say(fail(e)); return null; });
    if (mine !== ticket || !found) return;
    say('');
    input.hidden = !text && !found.length;
    list.replaceChildren(...found.map((file) => {
      const row = el('button', { type: 'button', class: 'person-row' },
        el('span', { class: 'min-w-0 flex-1' }, el('span', { class: 'block truncate font-medium' }, el('bdi', {}, labelOfFile(file))), ...(file.name ? [el('span', { class: 'block truncate text-sm text-muted' }, el('bdi', {}, file.code))] : [])),
        el('span', { class: 'shrink-0 text-sm text-muted' }, scansText(file.scans, t)));
      row.addEventListener('click', () => choose(file));
      return el('li', {}, row);
    }));
    if (!found.length) list.append(el('li', { class: 'py-4 text-muted' }, text ? t('No file found.', 'ما لقينا ملف.') : isAdmin() ? t('There are no health files yet. Add the first one.', 'ما فيه ملفات صحية للحين. أضف أول ملف.') : t('There are no health files yet. Your hospital’s admin adds them.', 'ما فيه ملفات صحية للحين. مدير المستشفى هو اللي يضيفها.')));
  };
  input.addEventListener('input', () => void search());
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const rows = list.querySelectorAll<HTMLButtonElement>('button');
    if (rows.length === 1) rows[0]!.click();
  });
  const add = el('button', { type: 'button', class: 'btn btn-quiet mt-3 w-full' }, t('Add a health file', 'إضافة ملف صحي'));
  add.addEventListener('click', async () => { const file = await fileForm(); if (file) choose(file); });
  host.replaceChildren(input, wrong, list, ...(isAdmin() ? [add] : []));
  void search();
}

/** Asks whose scan this is, in a small window. */
export function askPatient(save: (id: string) => Promise<PatientFile>): Promise<PatientFile | null> {
  return open<PatientFile>((done) => {
    const host = el('div', { class: 'mt-4' });
    peopleList(host, async (file) => done(await save(file.id)));
    return [el('h2', { class: 'text-2xl' }, t('Whose scan is this?', 'لمين هذه الأشعة؟')), host, buttons(null, done)];
  });
}

/** Adds a health file, or changes the one that is given. */
export function fileForm(old?: PatientFile): Promise<PatientFile | null> {
  const names = byName();
  return open<PatientFile>((done) => {
    const name = el('input', { class: 'input', maxlength: '80', autocomplete: 'off', dir: 'auto' });
    const code = el('input', { class: 'input', maxlength: '40', autocomplete: 'off', dir: 'ltr' });
    name.value = old?.name ?? '';
    code.value = old?.code ?? '';
    const wrong = el('p', { class: 'error mt-4', role: 'alert', hidden: '' });
    const say = (text: string, at?: HTMLElement) => { wrong.textContent = text; wrong.hidden = !text; at?.focus(); };
    const go = el('button', { class: 'btn btn-main flex-1' }, old ? t('Save', 'حفظ') : t('Add', 'أضف'));
    const form = el('form', {},
      el('h2', { class: 'text-2xl' }, old ? t('Change the health file', 'تعديل الملف الصحي') : t('A new health file', 'ملف صحي جديد')),
      el('div', { class: 'mt-5 grid gap-5' },
        ...(names ? [el('label', { class: 'field' }, el('span', {}, t('Name', 'الاسم')), name)] : []),
        el('label', { class: 'field' }, el('span', {}, names && !old ? t('File number (optional)', 'رقم الملف (اختياري)') : t('File number', 'رقم الملف')), code)),
      wrong, buttons(go, done));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const given = { name: name.value.trim(), code: code.value.trim() };
      if (names && given.name.length < 2) return say(t('Write at least two letters of the name.', 'اكتب حرفين على الأقل من الاسم.'), name);
      if ((!names || old || given.code) && !CODE.test(given.code)) return say(t('A file number has letters, numbers, dots and dashes only.', 'رقم الملف حروف وأرقام ونقاط وشرطات فقط.'), code);
      go.disabled = true;
      api<PatientFile>(old ? 'PATCH' : 'POST', old ? `/api/patients/${old.id}` : '/api/patients', given).then(done, (error: unknown) => { go.disabled = false; say(fail(error)); });
    });
    return [form];
  });
}
