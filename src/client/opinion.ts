import type { ModelResult } from '~/lib/contract';
import { labelOf, nameOf, unitOf, valueOf } from '~/lib/labels';
import { abnormalLevels, density, findings, headline, score } from '~/lib/summary';
import { EXPERTS } from '~/lib/experts';
import type { Task } from '~/lib/tasks';
import { hexOf } from './colors';
import { el, t } from './dom';
import type { Viewer } from './viewer';

/** Shows a model's result in plain words. Pressing a line moves the viewer to it. */
export function showOpinion(host: HTMLElement, task: Task, result: ModelResult, viewer: Viewer, sample = false): void {
  const head = headline(task, result, t);
  const parts: Node[] = [
    el('h2', { class: 'opinion-title' }, ...(head.alert ? [el('span', { class: 'finding', 'aria-hidden': 'true' })] : []), head.title),
    el('p', { class: 'opinion-text' }, head.text),
  ];

  const row = (name: string, value: string, key?: string, dot?: string) => {
    const content = [...(dot ? [el('span', { class: 'dot', style: `background:${dot}` })] : []), el('span', { class: 'grow' }, name), el('strong', {}, value)];
    if (!key) return el('div', { class: 'opinion-row' }, ...content);
    const button = el('button', { type: 'button', class: 'opinion-row is-link', title: t('Show on the scan', 'اعرضها على الأشعة') }, ...content);
    button.addEventListener('click', () => viewer.focus(key));
    return button;
  };

  if (task === 'brain_mri' && head.alert) {
    const regions = new Set(result.mask?.labels.map((l) => l.key));
    const list = el('div', { class: 'opinion-rows' });
    for (const m of result.measurements) {
      if (m.key === 'whole' || m.key === 'diameter') continue;
      list.append(row(t(labelOf(m.key, m.label)), `${m.value} ${t(unitOf(m.unit))}`, regions.has(m.key) ? m.key : undefined, regions.has(m.key) ? hexOf(m.key) : undefined));
    }
    parts.push(list);
  } else if (task === 'mammogram') {
    const cancer = score(result, 'cancer') ?? 0;
    parts.push(el('div', { class: 'meter', role: 'img', 'aria-label': `${Math.round(cancer * 100)} / 100` }, el('span', { style: `inline-size:${cancer * 100}%` })));
    const letter = density(result);
    if (letter) parts.push(el('div', { class: 'opinion-rows' }, row(t('Breast density', 'كثافة الثدي'), letter)));
  } else if (task === 'ct' || task === 'mri' || task === 'xray') {
    const regions = new Set(result.mask?.labels.map((l) => l.key));
    const list = el('div', { class: 'opinion-rows' });
    for (const m of result.measurements) list.append(row(t(labelOf(m.key, t(nameOf(m.label)))), `${m.value} ${t(unitOf(m.unit))}`, regions.has(m.key) ? m.key : undefined, regions.has(m.key) ? hexOf(m.key) : undefined));
    const line = (s: ModelResult['scores'][number]) => row(t(labelOf(s.key, s.label)), t(`${(s.value * 100).toFixed(0)} / 100`, `${(s.value * 100).toFixed(0)} من 100`));
    const found = findings(result);
    for (const s of found ?? result.scores) list.append(line(s));
    if (list.childElementCount) parts.push(list);
    const rest = found ? result.scores.filter((s) => !found.includes(s)) : [];
    if (rest.length) parts.push(el('details', { class: 'more' }, el('summary', {}, t('The other findings', 'بقية العلامات')), el('div', { class: 'opinion-rows' }, ...rest.map(line))));
  } else {
    const levels = abnormalLevels(result, t);
    if (levels.length) {
      const list = el('div', { class: 'opinion-rows' });
      for (const level of levels) {
        const node = row(level.findings.join(t(', ', '، ')), level.level, level.focus);
        node.classList.add('is-level');
        list.append(node);
      }
      parts.push(list);
    }
    const all = el('details', { class: 'more' }, el('summary', {}, t('All grades', 'كل التقييمات')));
    const names = [...new Set(result.grades.map((g) => g.level))];
    for (const name of names) {
      const cells = result.grades.filter((g) => g.level === name).map((g) => `${t(labelOf(g.key, g.label))}: ${t(valueOf(g.value))}`);
      all.append(el('p', {}, el('strong', { dir: 'ltr' }, name), ` ${cells.join(t(', ', '، '))}`));
    }
    parts.push(all);
  }
  // Closed at first, so the doctor can look before reading what others said.
  const expert = sample ? EXPERTS[task] : undefined;
  if (expert) parts.push(el('details', { class: 'more' }, el('summary', {}, t('What doctors found in this scan', 'رأي الأطباء في هذه الأشعة')), ...expert.map((line) => el('p', {}, t(line)))));
  host.replaceChildren(...parts);
}
