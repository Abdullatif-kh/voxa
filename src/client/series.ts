/** The images of a scan, each with a real picture and its kind, and an empty place for every image a model still needs. */
import { TASKS, type Task } from '~/lib/tasks';
import { chips } from './choices';
import { buttons, open } from './dialogs';
import { busy, el, sendFile, t } from './dom';
import type { Found, Item } from './intake';
import { preview } from './preview';

interface Hooks { change: (item: Item, role: string) => void; remove: (item: Item) => void; add: (role: string) => void }

const icon = (path: string, size = 22) => {
  const box = document.createElement('span');
  box.className = 'grid place-items-center';
  box.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="${path}"/></svg>`;
  return box;
};

/** `roles` are the places the doctor can choose from, and `missing` the ones a model still needs. */
export function seriesCards(host: HTMLElement, task: Task, items: Item[], roles: string[], missing: string[], on: Hooks): void {
  const info = TASKS[task];
  const name = (role: string) => t(info.roles[role] ?? [role, role]);
  host.className = 'series';
  host.replaceChildren(
    ...items.map((item) => {
      const kind = el('div', { role: 'group', 'aria-label': t('Kind of image', 'نوع الصورة') });
      if (info.sorted) chips(kind, roles.map((role) => ({ value: role, name: name(role) })), item.role, (role) => on.change(item, role));
      const remove = el('button', { type: 'button', class: 'series-remove', 'aria-label': t('Remove this image', 'أزل هذه الصورة'), 'data-tip': t('Remove', 'إزالة') }, icon('M6 6l12 12M18 6L6 18', 18));
      remove.addEventListener('click', () => on.remove(item));
      return el('div', { class: 'series-card' },
        el('div', { class: 'series-frame' }, preview(item.blob, info.volume), remove),
        ...(info.sorted ? [kind] : []),
        el('p', { class: 'text-sm text-muted tabular-nums', dir: 'ltr' }, item.label),
        ...(item.gaps ? [el('p', { class: 'error' }, t(`${item.gaps} slices seem to be missing.`, `يبدو أن ${item.gaps} من المقاطع مفقودة.`))] : []));
    }),
    ...missing.map((role) => {
      const place = el('button', { type: 'button', class: 'series-empty', 'data-add': role }, icon('M12 5v14M5 12h14', 26), el('span', { class: 'font-medium' }, name(role)), el('span', { class: 'text-sm text-muted' }, t('Add it', 'أضفها')));
      place.addEventListener('click', () => on.add(role));
      return place;
    }),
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
export async function addSeries(caseId: string, task: Task, have: string[], wanted: string[], role?: string): Promise<boolean> {
  const files = await pickFiles();
  if (!files.length) return false;
  const { readFiles, sort } = await import('./intake');
  const intake = await readFiles(files);
  let found: Found[] = intake.found;
  const chosen = new Map<Blob, string>();
  if (role && found.length === 1) chosen.set(found[0]!.blob, role);
  const roles = Object.keys(TASKS[task].roles).filter((r) => !have.includes(r));
  return (await open<true>((done) => {
    const host = el('div');
    const wrong = el('p', { class: 'error mt-4', role: 'alert', hidden: '' });
    const send = el('button', { type: 'button', class: 'btn btn-main flex-1' }, t('Add to the scan', 'أضفها إلى الأشعة'));
    let items: Item[] = [];
    const draw = () => {
      items = sort(found, task, chosen, have).items;
      const left = wanted.filter((r) => !have.includes(r) && !items.some((i) => i.role === r));
      seriesCards(host, task, items, roles, left, {
        change: (item, to) => { const other = items.find((o) => o.role === to); if (other) chosen.set(other.blob, item.role); chosen.set(item.blob, to); draw(); },
        remove: (item) => { found = found.filter((f) => f.blob !== item.blob); draw(); },
        add: (to) => void pickFiles().then(async (more) => {
          if (!more.length) return;
          const next = (await readFiles(more)).found;
          if (next.length === 1) chosen.set(next[0]!.blob, to);
          for (const i of items) chosen.set(i.blob, i.role);
          found = [...found, ...next];
          draw();
        }).catch(() => { wrong.textContent = t('Voxa could not read this file.', 'لم يستطع فوكسا قراءة هذا الملف.'); wrong.hidden = false; }),
      });
      send.disabled = !items.length;
    };
    send.addEventListener('click', () => void busy(send, async () => {
      for (const [i, item] of items.entries()) {
        send.textContent = t(`Sending ${i + 1} of ${items.length}…`, `جارٍ الإرسال ${i + 1} من ${items.length}…`);
        await sendFile(caseId, item.role, item.blob, () => {});
      }
      done(true);
    }).then(() => { send.textContent = t('Add to the scan', 'أضفها إلى الأشعة'); }));
    draw();
    return [el('h2', { class: 'mb-5 text-2xl' }, t('Add to this scan', 'أضف إلى هذه الأشعة')), host, wrong, buttons(send, done)];
  }, 'dialog dialog-wide')) === true;
}
