/** Chooses which model to recommend for a scan, and says why.
 *
 *  The order of the checks follows the published advice for choosing imaging AI (see docs/engineering/06-models.md):
 *  what the model was made for comes first, then whether the scan has what it needs, then how it did in this hospital. */
import { TASKS, type Task, type Text } from './tasks';

export const BODY = {
  head: ['the head', 'الرأس'],
  neck: ['the neck', 'الرقبة'],
  chest: ['the chest', 'الصدر'],
  breast: ['the breast', 'الثدي'],
  abdomen: ['the abdomen', 'البطن'],
  pelvis: ['the pelvis', 'الحوض'],
  spine: ['the spine', 'العمود الفقري'],
  limb: ['the arms and legs', 'الأطراف'],
} as const satisfies Record<string, Text>;
export type Body = keyof typeof BODY;
export const BODY_IDS = Object.keys(BODY) as [Body, ...Body[]];

export interface Fits { body?: Body[]; max_slice_mm?: number }
export interface Offer {
  id: string;
  name: string;
  required: string[];
  variants: { id: string; name: string; description: string }[];
  fits: Fits;
  answers: number; // how often this hospital's doctors answered it
  agree: number;
}
export interface Facts { task: Task; roles: string[]; body?: Body; slice?: number }
export interface Choice {
  value: string; // "model|variant"
  name: string;
  version: string; // empty when the model has only one
  text: string;
  state: 'recommended' | 'fits' | 'careful' | 'no';
  why?: Text;
}

/** Fewer answers than this say nothing about a model. */
const ENOUGH = 10;

const PLACE: [Body, RegExp][] = [
  ['breast', /breast|mammo/],
  ['spine', /spine|lumb|sacr|l-?s\b|vertebra|myelo/],
  ['head', /brain|head|skull|flair|cranial|orbit|sinus|pituitary/],
  ['neck', /neck|thyroid|carotid|larynx/],
  ['chest', /chest|thorax|lung|pulmon|cardiac|heart|hrct|rib/],
  ['abdomen', /abd|liver|kidney|renal|pancrea|spleen|biliary|bowel|kub/],
  ['pelvis', /pelvi|prostate|bladder|uter|hip/],
  ['limb', /knee|leg|foot|ankle|hand|wrist|arm|elbow|shoulder|femur|tibia|humer|finger|extremity/],
];

/** Reads the part of the body from the words in the file. The tag is wrong in about 15% of studies, so the doctor always confirms the exam. */
export function bodyOf(task: Task, words: string): Body | undefined {
  if (task === 'brain_mri') return 'head';
  if (task === 'mammogram') return 'breast';
  if (task === 'lumbar_mri') return 'spine';
  const text = words.toLowerCase().replace(/[_^]/g, ' ');
  return PLACE.find(([, pattern]) => pattern.test(text))?.[0];
}

const join = (texts: Text[]): Text => [texts.map((x) => x[0]).join(', '), texts.map((x) => x[1]).join('، ')];

function judge(offer: Offer, scan: Facts): { state: 'fits' | 'careful' | 'no'; score: number; why?: Text } {
  const missing = offer.required.filter((role) => !scan.roles.includes(role));
  if (missing.length) {
    const names = join(missing.map((role) => TASKS[scan.task].roles[role] ?? [role, role]));
    return { state: 'no', score: -100, why: [`Also needs: ${names[0]}`, `يحتاج أيضًا: ${names[1]}`] };
  }
  const { body = [], max_slice_mm: max } = offer.fits;
  const made = join(body.map((b) => BODY[b]));
  if (body.length && scan.body && !body.includes(scan.body)) return { state: 'no', score: -100, why: [`Made for ${made[0]}`, `مخصص لـ: ${made[1]}`] };

  const rate = offer.answers >= ENOUGH ? offer.agree / offer.answers : null;
  const score = (body.length && scan.body ? 2 : 0) + (max && scan.slice ? 1 : 0) + (rate === null ? 0 : (rate - 0.5) * 4);
  if (max && scan.slice && scan.slice > max + 0.05) {
    const mm = scan.slice.toFixed(1);
    return { state: 'careful', score: score - 10, why: [`The slices are ${mm} mm apart. It was made for ${max} mm or less.`, `المسافة بين المقاطع ${mm} مم، وهو مخصص لـ ${max} مم أو أقل.`] };
  }
  if (rate !== null) {
    const percent = Math.round(rate * 100);
    return { state: rate < 0.5 ? 'careful' : 'fits', score, why: [`Your doctors agreed with ${percent}% of its ${offer.answers} opinions.`, `وافق أطباؤكم على ${percent}% من آرائه (${offer.answers}).`] };
  }
  if (body.length && scan.body) return { state: 'fits', score, why: [`Made for ${made[0]}, and has every series it needs.`, `مخصص لـ: ${made[1]}، وكل ما يحتاجه موجود.`] };
  return { state: 'fits', score, why: ['Made for this kind of scan, and has every series it needs.', 'مخصص لهذا النوع من الأشعة، وكل ما يحتاجه موجود.'] };
}

/** Every version of every model for this exam, the best one first. The first version of a model is the one its maker chose as the default. */
export function recommend(offers: Offer[], scan: Facts): Choice[] {
  const judged = offers.map((offer) => ({ offer, ...judge(offer, scan) })).sort((a, b) => b.score - a.score);
  const best = judged[0]?.state === 'fits' ? judged[0] : undefined;
  return judged.flatMap(({ offer, state, why }) =>
    offer.variants.map((v, i): Choice => {
      const top = offer === best?.offer && i === 0;
      return { value: `${offer.id}|${v.id}`, name: offer.name, version: offer.variants.length > 1 ? v.name : '', text: v.description, state: top ? 'recommended' : state, why: top || state !== 'fits' ? why : undefined };
    }),
  );
}
