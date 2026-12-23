/** The images of a scan, each with a real picture and its kind, and an empty place for every image a model still needs. */
import { listed } from '~/lib/i18n';
import { TASKS, type Task } from '~/lib/tasks';
import { chips } from './choices';
import { buttons, open } from './dialogs';
import { busy, el, lang, sendFile, t } from './dom';
import type { Found, Item } from './intake';
import { preview } from './preview';

interface Hooks { change: (item: Item, role: string) => void; remove: (item: Item) => void; add: () => void }

const icon = (path: string, size = 22) => {
  const box = document.createElement('span');
  box.className = 'inline-grid place-items-center';
  box.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="${path}"/></svg>`;
  return box;
};

/** `roles` are the kinds the doctor can choose from, and `missing` the ones a model still needs. An image whose file says what
 *  it is only shows its kind. The choices appear when Voxa is not sure, or when the doctor says that a kind is wrong. */
export function seriesCards(host: HTMLElement, task: Task, items: Item[], roles: string[], missing: string[], on: Hooks): void {
  const info = TASKS[task];
  const name = (role: string) => t(info.roles[role] ?? [role, role]);
  const again = () => seriesCards(host, task, items, roles, missing, on);
  const editing = host.dataset.editing === 'yes';
  const grid = el('div', { class: 'series' });
  const guessed = items.some((i) => !i.sure);
  const fix = el('button', { type: 'button', class: 'link inline-flex min-h-11 items-center' }, editing ? t('Done', 'تم') : guessed ? t('Change a kind', 'تعديل النوع') : t('Is a kind wrong? Change it', 'نوع صورة غلط؟ عدله'));
  const line = el('div', { class: 'mt-3 flex flex-wrap items-center gap-x-3' }, ...(guessed && !editing ? [el('span', { class: 'font-medium' }, t('The files do not say their kinds, so Voxa went by how they look. Check them.', 'الملفات ما فيها نوع الصور، ففوكسا عرفها من شكلها. تأكد منها.'))] : []), fix);
  fix.addEventListener('click', () => { host.dataset.editing = editing ? '' : 'yes'; again(); });
  host.replaceChildren(grid, ...(info.sorted && items.length ? [line] : []));
  grid.replaceChildren(
    ...items.map((item) => {
      const kind = el('div', { class: 'series-kind' });
      if (info.sorted && !editing) kind.append(...(item.sure ? [icon('M4 12.5l5.5 5.5L20 7', 18)] : []), name(item.role));
      else if (info.sorted) {
        const choice = el('div', { role: 'group', 'aria-label': t('Kind of image', 'نوع الصورة') });
        chips(choice, roles.map((role) => ({ value: role, name: name(role) })), item.role, (role) => on.change(item, role));
        kind.append(choice);
      }
      const remove = el('button', { type: 'button', class: 'series-remove', 'aria-label': t('Remove this image', 'أزل هذه الصورة'), 'data-tip': t('Remove', 'إزالة') }, icon('M6 6l12 12M18 6L6 18', 18));
      remove.addEventListener('click', () => on.remove(item));
      return el('div', { class: 'series-card' },
        el('div', { class: 'series-frame' }, preview(item.blob, info.volume), remove),
        ...(info.sorted ? [kind] : []),
        ...(info.sorted ? [] : [el('p', { class: 'text-sm text-muted tabular-nums', dir: 'ltr' }, item.label)]),
        ...(item.gaps ? [el('p', { class: 'error' }, t(`${item.gaps} slices seem to be missing.`, `يبدو أن ${item.gaps} من المقاطع مفقودة.`))] : []));
    }),
    ...(missing.length ? [(() => {
      const place = el('button', { type: 'button', class: 'series-empty', 'data-add': '' }, icon('M12 5v14M5 12h14', 26),
        el('span', { class: 'font-medium' }, t('Add what is left', 'أضف الباقي')),
        el('span', { class: 'text-sm' }, listed(missing.map(name), lang)),
        ...(missing.length > 1 ? [el('span', { class: 'text-sm text-muted' }, t('Choose them all at once', 'اخترها كلها مرة واحدة'))] : []));
      place.addEventListener('click', on.add);
      return place;
    })()] : []),
  );
}

export function pickFiles(): Promise<File[]> {
  return new Promise((done) => {
    const input = el('input', { type: 'file', multiple: '', hidden: '' });
    input.addEventListener('change', () => { done([...(input.files ?? [])]); input.remove(); });
    input.addEventListener('cancel', () => { done([]); input.remove(); });
    document.body.append(input);
    input.click();
  });
}

/** Adds images to a scan that is already saved. Resolves to true when they arrived. */
export async function addSeries(caseId: string, task: Task, have: string[], wanted: string[]): Promise<boolean> {
  const files = await pickFiles();
  if (!files.length) return false;
  const { once, readFiles, sort } = await import('./intake');
  const intake = await readFiles(files);
  let found: Found[] = intake.found;
  const chosen = new Map<Blob, string>();
  const roles = Object.keys(TASKS[task].roles).filter((r) => !have.includes(r));
  return (await open<true>((done) => {
    const host = el('div');
    const wrong = el('p', { class: 'error mt-4', role: 'alert', hidden: '' });
    const send = el('button', { type: 'button', class: 'btn btn-main flex-1' }, t('Add to the scan', 'أضفها للأشعة'));
    let items: Item[] = [];
    const draw = () => {
      items = sort(found, task, chosen, have).items;
      const left = wanted.filter((r) => !have.includes(r) && !items.some((i) => i.role === r));
      seriesCards(host, task, items, roles, left, {
        change: (item, to) => { const other = items.find((o) => o.role === to); if (other) chosen.set(other.blob, item.role); chosen.set(item.blob, to); draw(); },
        remove: (item) => { found = found.filter((f) => f.blob !== item.blob); chosen.delete(item.blob); draw(); },
        add: () => void pickFiles().then(async (more) => {
          if (!more.length) return;
          const next = (await readFiles(more)).found;
          for (const i of items) if (i.sure) chosen.set(i.blob, i.role);
          found = once([...found, ...next]);
          draw();
        }).catch(() => { wrong.textContent = t('Voxa could not read this file.', 'ما قدر فوكسا يقرأ هذا الملف.'); wrong.hidden = false; }),
      });
      send.disabled = !items.length;
    };
    send.addEventListener('click', () => void busy(send, async () => {
      for (const [i, item] of items.entries()) {
        send.textContent = t(`Sending ${i + 1} of ${items.length}…`, `يرسل ${i + 1} من ${items.length}…`);
        await sendFile(caseId, item.role, item.blob, () => {});
      }
      done(true);
    }).then(() => { send.textContent = t('Add to the scan', 'أضفها للأشعة'); }));
    draw();
    return [el('h2', { class: 'mb-5 text-2xl' }, t('Add to this scan', 'أضف لهذه الأشعة')), host, wrong, buttons(send, done)];
  }, 'dialog dialog-wide')) === true;
}
