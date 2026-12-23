/** Arabic and plain-English names for what models return, by key. Unknown keys keep the model's own label. */
import type { Text } from './tasks';

const LABELS: Record<string, Text> = {
  whole: ['Whole area', 'المنطقة كاملة'],
  enhancing: ['Bright with contrast', 'الجزء المضيء مع الصبغة'],
  core: ['Core', 'اللب'],
  edema: ['Swelling around it', 'التورم حولها'],
  diameter: ['Longest width', 'أطول قطر'],
  cancer: ['Cancer score', 'درجة الاشتباه بالسرطان'],
  density: ['Breast density', 'كثافة الثدي'],
  pfirrmann: ['Disc wear', 'تآكل القرص'],
  herniation: ['Herniation', 'انزلاق غضروفي'],
  narrowing: ['Narrowing', 'تضيق'],
  bulging: ['Bulging', 'انتفاخ'],
  slip: ['Vertebra slip', 'انزلاق فقرة'],
  modic: ['Bone marrow change', 'تغير نخاع العظم'],
  endplate: ['Endplate damage', 'ضرر الصفيحة الطرفية'],
  malignancy: ['Suspicion of cancer', 'الاشتباه بالسرطان'],
  spiculation: ['Spikes on the edge', 'أشواك على الحافة'],
  lobulation: ['Lobes', 'تفصص'],
  margin: ['Sharpness of the edge', 'وضوح الحافة'],
  texture: ['Solidity', 'الصلابة'],
  canal: ['Spinal canal', 'القناة الشوكية'],
  // Chest X-ray
  atelectasis: ['Collapsed part of a lung', 'انخماص جزء من الرئة'],
  consolidation: ['Consolidation', 'تصلد في الرئة'],
  infiltration: ['Infiltration', 'ارتشاح في الرئة'],
  pneumothorax: ['Air around the lung', 'هواء حول الرئة'],
  lung_edema: ['Fluid in the lungs', 'سوائل في الرئتين'],
  emphysema: ['Emphysema', 'انتفاخ الرئة'],
  fibrosis: ['Scarring', 'تليف'],
  effusion: ['Fluid around the lung', 'سوائل حول الرئة'],
  pneumonia: ['Pneumonia', 'التهاب رئوي'],
  pleural_thickening: ['Thick lining of the lung', 'سماكة غشاء الرئة'],
  cardiomegaly: ['Large heart', 'تضخم القلب'],
  nodule: ['Nodule', 'عقيدة'],
  mass: ['Mass', 'كتلة'],
  hernia: ['Hernia', 'فتق'],
  lung_lesion: ['Lung lesion', 'آفة في الرئة'],
  fracture: ['Fracture', 'كسر'],
  lung_opacity: ['Lung opacity', 'عتامة في الرئة'],
  enlarged_cardiomediastinum: ['Wide middle of the chest', 'اتساع منتصف الصدر'],
};
const VALUES: Record<string, Text> = { Yes: ['Yes', 'نعم'], No: ['No', 'لا'], None: ['None', 'لا يوجد'], 'Type 1': ['Type 1', 'النوع 1'], 'Type 2': ['Type 2', 'النوع 2'], 'Type 3': ['Type 3', 'النوع 3'] };
const UNITS: Record<string, Text> = { mL: ['mL', 'مل'], mm: ['mm', 'مم'] };

/** Names such as "Nodule 1" or "Disc L4/L5". */
export const nameOf = (label: string): Text => [label, label.replace('Nodule', 'العقيدة').replace('Disc', 'القرص')];

export const labelOf = (key: string, fallback: string): Text => LABELS[key] ?? [fallback, fallback];
export const valueOf = (value: string): Text => VALUES[value] ?? [value, value];
export const unitOf = (unit: string): Text => UNITS[unit] ?? [unit, unit];

/** The names and descriptions of the open models' versions. Any other model shows its own words. */
const VERSIONS: Record<string, string> = {
  'Read once': 'قراءة واحدة', 'Read 3 times': '3 قراءات', 'Read 8 times': '8 قراءات', Standard: 'الأساسي',
  Fast: 'سريع', Careful: 'دقيق وأبطأ', Full: 'كامل', Quick: 'سريع', // other models, and readings from before the names changed
  'Reads the scan once. The fastest.': 'يقرأ الأشعة مرة واحدة، وهذا الأسرع.',
  'Reads the scan 8 times, mirrored, and takes the average. Slower.': 'يقرأ الأشعة 8 مرات من اتجاهات مختلفة وياخذ المتوسط، وهذا أبطأ.',
  'Three networks read each view, then their answers are averaged.': 'ثلاث شبكات تقرأ كل صورة، وناخذ المتوسط.',
  'One network reads each view. About three times faster.': 'شبكة وحدة تقرأ كل صورة، وأسرع بحوالي 3 مرات.',
  'Looks for 18 findings on a chest X-ray taken from the front.': 'يدور على 18 علامة في أشعة صدر من الأمام.',
};
export const versionOf = (words: string): Text => [words, VERSIONS[words] ?? words];

/** Score levels published by a model's own authors. Voxa never makes up a cut-off. */
export const RECALL_LEVEL: Record<string, number> = { Mammoscreen: 0.0127 };
/** The same, for models that score many findings. TorchXRayVision moves every finding so that 0.5 is its cut-off. */
export const FINDING_LEVEL: Record<string, number> = { TorchXRayVision: 0.5 };

/** What the open models are best for, in the words of their makers. A model we do not know says it in its own description. */
export const BEST_FOR: Record<string, Text> = {
  'BraTS SegResNet': ['Best for gliomas, a kind of brain tumour. It marks the tumour and measures it.', 'الأفضل لأورام الدماغ الدبقية. يحدد الورم ويقيسه.'],
  TorchXRayVision: ['Best for a chest X-ray of an adult, taken from the front.', 'الأفضل لأشعة صدر البالغين من الأمام.'],
  Mammoscreen: ['Best for breast cancer screening. It gives a score and does not say where.', 'الأفضل للكشف المبكر عن سرطان الثدي. يعطي درجة وما يحدد المكان.'],
};
