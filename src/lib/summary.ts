/** Turns a model's result into words. The case page, the demo and the report all use the same ones. */
import type { ModelResult } from './contract';
import { FINDING_LEVEL, labelOf, nameOf, RECALL_LEVEL, unitOf, valueOf } from './labels';
import { PLACES, type Body, type Task, type Text } from './tasks';

type Say = (en: string | Text, ar?: string) => string;

export const measure = (result: ModelResult, key: string) => result.measurements.find((m) => m.key === key)?.value;
export const score = (result: ModelResult, key: string) => result.scores.find((s) => s.key === key)?.value;

export interface Level { level: string; findings: string[]; focus?: string }

/** The spine levels that have at least one abnormal grade. */
export function abnormalLevels(result: ModelResult, t: Say): Level[] {
  const levels = new Map<string, Level>();
  for (const g of result.grades) {
    if (!g.abnormal) continue;
    const level = levels.get(g.level) ?? { level: g.level, findings: [], focus: result.mask?.labels.find((l) => l.label === `Disc ${g.level}`)?.key };
    const name = t(labelOf(g.key, g.label));
    level.findings.push(g.key === 'pfirrmann' ? t(`${name}, grade ${g.value} of 5`, `${name} درجة ${g.value} من 5`) : g.value === 'Yes' ? name : `${name}: ${t(valueOf(g.value))}`);
    levels.set(g.level, level);
  }
  return [...levels.values()];
}

export function headline(task: Task, result: ModelResult, t: Say): { title: string; text: string; alert: boolean } {
  if (task === 'brain_mri') {
    const whole = measure(result, 'whole') ?? 0;
    if (whole <= 0) return { title: t('Nothing to review', 'لا شيء للمراجعة'), text: t('The model did not mark any area.', 'النموذج ما حدد أي منطقة.'), alert: false };
    const width = measure(result, 'diameter');
    return {
      title: t('An area to review', 'منطقة تحتاج مراجعة'),
      text: width
        ? t(`It looks like a tumour. It fills ${whole.toFixed(0)} mL, and its bright part is ${(width / 10).toFixed(1)} cm wide.`, `تبدو كورم. حجمها ${whole.toFixed(0)} مل، وعرض جزئها المضيء ${(width / 10).toFixed(1)} سم.`)
        : t(`It looks like a tumour and fills ${whole.toFixed(0)} mL.`, `تبدو كورم وحجمها ${whole.toFixed(0)} مل.`),
      alert: true,
    };
  }
  if (task === 'ct') {
    const nodules = result.measurements.filter((m) => m.unit === 'mm');
    const n = nodules.length;
    if (!n) return { title: t('Nothing to review', 'لا شيء للمراجعة'), text: t('Nothing was marked.', 'ما فيه شي محدد.'), alert: false };
    const largest = Math.max(...nodules.map((m) => m.value));
    return {
      title: n === 1 ? t('1 nodule to review', 'عقيدة واحدة للمراجعة') : t(`${n} nodules to review`, n === 2 ? 'عقيدتان للمراجعة' : `${n} عقيدات للمراجعة`),
      text: t(`The largest is ${largest.toFixed(0)} mm wide.`, `عرض أكبرها ${largest.toFixed(0)} مم.`),
      alert: true,
    };
  }
  if (task === 'mri' || task === 'xray') return plain(result, t);
  if (task === 'mammogram') {
    const cancer = score(result, 'cancer') ?? 0;
    const limit = RECALL_LEVEL[result.model.name];
    const shown = cancer < 0.1 ? (cancer * 100).toFixed(1) : (cancer * 100).toFixed(0);
    if (limit === undefined) return { title: t(`Score ${shown} of 100`, `الدرجة ${shown} من 100`), text: t('A higher score means more suspicion.', 'كلما زادت الدرجة زاد الاشتباه.'), alert: false };
    const high = cancer >= limit;
    return {
      title: high ? t('Suspicious', 'مشتبه بها') : t('Low suspicion', 'اشتباه منخفض'),
      text: t(`Score ${shown} of 100. The model's authors call a woman back from ${(limit * 100).toFixed(1)}.`, `الدرجة ${shown} من 100. مطورو النموذج يطلبون فحص زيادة من درجة ${(limit * 100).toFixed(1)}.`),
      alert: high,
    };
  }
  const levels = abnormalLevels(result, t);
  const n = levels.length;
  return n
    ? {
        title: n === 1 ? t('1 disc to review', 'قرص واحد للمراجعة') : t(`${n} discs to review`, n === 2 ? 'قرصان للمراجعة' : `${n} أقراص للمراجعة`),
        text: t(`Findings at ${levels.map((l) => l.level).join(', ')}.`, `فيه ملاحظات عند ${levels.map((l) => l.level).join('، ')}.`),
        alert: true,
      }
    : { title: t('Nothing to review', 'لا شيء للمراجعة'), text: t('No disc was graded as abnormal.', 'كل الأقراص تقييمها طبيعي.'), alert: false };
}

/** One short line for the lists: what was found, and where. */
export function findingOf(task: Task, result: ModelResult, body: Body | '' = ''): Text {
  const say = (n: 0 | 1): string => {
    const t: Say = (en, ar) => (typeof en === 'string' ? (n ? ar! : en) : en[n]);
    const head = headline(task, result, t);
    if (!head.alert) return task === 'mammogram' ? `${head.title}` : t('Nothing was found to review', 'لا شيء للمراجعة');
    if (task === 'brain_mri') {
      const width = measure(result, 'diameter');
      const size = width ? t(`${(width / 10).toFixed(1)} cm`, `${(width / 10).toFixed(1)} سم`) : t(`${measure(result, 'whole')!.toFixed(0)} mL`, `${measure(result, 'whole')!.toFixed(0)} مل`);
      const place = result.place ? t(`, ${PLACES[result.place][0]} of the brain`, ` في الجهة ${PLACES[result.place][1]} من الدماغ`) : '';
      return t(`Possible tumour, ${size}${place}`, `ورم محتمل ${size}${place}`);
    }
    if (task === 'ct') {
      const nodules = result.measurements.filter((m) => m.unit === 'mm');
      const largest = Math.max(...nodules.map((m) => m.value)).toFixed(0);
      const count = nodules.length;
      const place = body === 'chest' ? t(' in the lungs', ' في الرئة') : '';
      return count === 1 ? t(`One nodule${place}, ${largest} mm`, `عقيدة واحدة${place}، ${largest} مم`) : t(`${count} nodules${place}, the largest is ${largest} mm`, `${count === 2 ? 'عقيدتان' : `${count} عقيدات`}${place}، أكبرها ${largest} مم`);
    }
    if (task === 'mammogram') return t(`Suspicious, ${((score(result, 'cancer') ?? 0) * 100).toFixed(0)} of 100`, `اشتباه في الثدي، ${((score(result, 'cancer') ?? 0) * 100).toFixed(0)} من 100`);
    if (task === 'lumbar_mri') {
      const levels = abnormalLevels(result, t).map((l) => `\u2066${l.level}\u2069`);
      return t(`Changes in the discs ${levels.join(', ')}`, `تغيرات في الأقراص ${levels.join('، ')}`);
    }
    const found = findings(result);
    if (!found) return head.title;
    const names = found.slice(0, 2).map((s) => t(labelOf(s.key, s.label))).join(t(', ', '، '));
    const rest = found.length - 2;
    return rest > 0 ? t(`${names}, and ${rest} more`, `${names}، ${rest === 1 ? 'وعلامة أخرى' : rest === 2 ? 'وعلامتان أخريان' : `و${rest} علامات أخرى`}`) : names;
  };
  return [say(0), say(1)];
}

/** The findings that reached the model's own cut-off, or undefined when its authors published none. */
export function findings(result: ModelResult): ModelResult['scores'] | undefined {
  const level = FINDING_LEVEL[result.model.name];
  return level === undefined || !result.scores.length ? undefined : result.scores.filter((s) => s.value >= level);
}

/** For exams without their own wording: how many areas and numbers the model returned. */
function plain(result: ModelResult, t: Say): { title: string; text: string; alert: boolean } {
  const found = findings(result);
  if (found) {
    const n = found.length;
    if (!n) return { title: t('Nothing to review', 'لا شيء للمراجعة'), text: t(`The model looked for ${result.scores.length} findings, and none reached its cut-off.`, `النموذج دور على ${result.scores.length} علامة، وما وصلت أي وحدة منها للحد.`), alert: false };
    return {
      title: n === 1 ? t('1 finding to review', 'علامة واحدة للمراجعة') : t(`${n} findings to review`, n === 2 ? 'علامتان للمراجعة' : n <= 10 ? `${n} علامات للمراجعة` : `${n} علامة للمراجعة`),
      text: t(`The model looked for ${result.scores.length}. These reached the cut-off its authors chose, 50 of 100.`, `النموذج دور على ${result.scores.length} علامة. هذه اللي وصلت للحد، وهو 50 من 100.`),
      alert: true,
    };
  }
  const n = result.mask?.labels.length ?? 0;
  return n
    ? { title: t('Marked areas', 'مناطق محددة'), text: t(`The model marked ${n}.`, `حدد النموذج ${n}.`), alert: true }
    : { title: t('The model answered', 'النموذج رد'), text: t('It marked no area.', 'ما حدد أي منطقة.'), alert: false };
}

/** Density as the letter with the highest score. */
export function density(result: ModelResult): string | undefined {
  const given = result.grades.find((g) => g.key === 'density')?.value;
  return given;
}

export interface DraftInput {
  task: Task;
  title: string;
  result: ModelResult | null; // null when the doctor read the scan without a model
  verdict: 'agree' | 'partly' | 'disagree' | null;
  note: string;
  marks?: { text: string; where: string }[]; // what the doctor measured
}

/** A first version of the report. The doctor edits it before signing. */
export function draftReport({ task, title, result, verdict, note, marks = [] }: DraftInput, t: Say): string {
  let impression = t('[Write your conclusion]', '[اكتب خلاصتك]');
  const lines: string[] = [t('Exam', 'الفحص'), title, '', t('Findings', 'النتائج')];
  if (!result) lines.push(note || t('[Write your findings]', '[اكتب نتائجك]'));
  else if (verdict === 'disagree') lines.push(note || t('[Write your findings]', '[اكتب نتائجك]'));
  else {
    const seen = findingOf(task, result);
    impression = t(seen) + (verdict === 'partly' ? `\n${note || t('[Write what you see differently]', '[اكتب الذي تختلف فيه]')}` : '');
    if (task === 'brain_mri') {
      if ((measure(result, 'whole') ?? 0) > 0) for (const m of result.measurements) lines.push(`- ${t(labelOf(m.key, m.label))}: ${m.value} ${t(unitOf(m.unit))}`);
      else lines.push(t('No area was marked.', 'لم تحدد أي منطقة.'));
    } else if (task === 'mammogram') {
      const letter = density(result);
      if (letter) lines.push(`- ${t('Breast density', 'كثافة الثدي')}: ${letter}`);
      lines.push(`- ${t(labelOf('cancer', 'Cancer score'))}: ${((score(result, 'cancer') ?? 0) * 100).toFixed(1)} ${t('/ 100', 'من 100')}`);
    } else if (task !== 'lumbar_mri') {
      for (const m of result.measurements) lines.push(`- ${t(labelOf(m.key, nameOf(m.label)[t('en', 'ar') === 'ar' ? 1 : 0]))}: ${m.value} ${t(unitOf(m.unit))}`);
      const found = findings(result);
      for (const s of found ?? result.scores) lines.push(`- ${t(labelOf(s.key, s.label))}: ${(s.value * 100).toFixed(1)} ${t('/ 100', 'من 100')}`);
      if (found && !found.length) lines.push(t('No finding reached the model’s cut-off.', 'لم تصل أي علامة إلى حد النموذج.'));
    } else {
      const levels = abnormalLevels(result, t);
      if (levels.length) for (const l of levels) lines.push(`- ${l.level}: ${l.findings.join(t(', ', '، '))}`);
      else lines.push(t('No abnormal disc.', 'لا يوجد قرص غير طبيعي.'));
    }
    if (note && verdict !== 'partly') lines.push('', note);
  }
  if (marks.length) lines.push('', t('Measured by the doctor', 'قياسات الطبيب'), ...marks.map((m) => `- ${m.where}: ${m.text.replace(/\n/g, ', ')}`));
  lines.push('', t('Impression', 'الخلاصة'), impression);
  return lines.join('\n');
}
