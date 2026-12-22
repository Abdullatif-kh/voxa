/** Arabic and plain-English names for what models return, by key. Unknown keys keep the model's own label. */
import type { Text } from './tasks';

const LABELS: Record<string, Text> = {
  whole: ['Whole area', 'المنطقة كاملة'],
  enhancing: ['Bright with contrast', 'الجزء المضيء مع الصبغة'],
  core: ['Core', 'اللب'],
  edema: ['Swelling around it', 'التورّم حولها'],
  diameter: ['Longest width', 'أطول قطر'],
  cancer: ['Cancer score', 'درجة الاشتباه بالسرطان'],
  density: ['Breast density', 'كثافة الثدي'],
  pfirrmann: ['Disc wear', 'تآكل القرص'],
  herniation: ['Herniation', 'انزلاق غضروفي'],
  narrowing: ['Narrowing', 'تضيّق'],
  bulging: ['Bulging', 'انتفاخ'],
  slip: ['Vertebra slip', 'انزلاق فقرة'],
  modic: ['Bone marrow change', 'تغيّر نخاع العظم'],
  endplate: ['Endplate damage', 'ضرر الصفيحة الطرفية'],
  malignancy: ['Suspicion of cancer', 'الاشتباه بالسرطان'],
  spiculation: ['Spikes on the edge', 'أشواك على الحافة'],
  lobulation: ['Lobes', 'تفصّص'],
  margin: ['Sharpness of the edge', 'وضوح الحافة'],
  texture: ['Solidity', 'الصلابة'],
  canal: ['Spinal canal', 'القناة الشوكية'],
};
const VALUES: Record<string, Text> = { Yes: ['Yes', 'نعم'], No: ['No', 'لا'], None: ['None', 'لا يوجد'], 'Type 1': ['Type 1', 'النوع 1'], 'Type 2': ['Type 2', 'النوع 2'], 'Type 3': ['Type 3', 'النوع 3'] };
const UNITS: Record<string, Text> = { mL: ['mL', 'مل'], mm: ['mm', 'مم'] };

/** Names such as "Nodule 1" or "Disc L4/L5". */
export const nameOf = (label: string): Text => [label, label.replace('Nodule', 'العقيدة').replace('Disc', 'القرص')];

export const labelOf = (key: string, fallback: string): Text => LABELS[key] ?? [fallback, fallback];
export const valueOf = (value: string): Text => VALUES[value] ?? [value, value];
export const unitOf = (unit: string): Text => UNITS[unit] ?? [unit, unit];

/** Score levels published by a model's own authors. Voxa never makes up a cut-off. */
export const RECALL_LEVEL: Record<string, number> = { Mammoscreen: 0.0127 };
