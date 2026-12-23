/** What each kind of scan is called, and which images it is made of. */
export type Task = 'brain_mri' | 'ct' | 'mammogram' | 'lumbar_mri' | 'mri' | 'xray';
export type Text = readonly [en: string, ar: string];

export interface TaskInfo {
  name: Text;
  sample?: string; // the folder of its open scan
  roles: Record<string, Text>;
  volume: boolean;
  sorted: boolean; // each image has a meaning of its own, such as FLAIR or T2
}

function numbered(n: number, key: string, en: string, ar: string): Record<string, Text> {
  return Object.fromEntries(Array.from({ length: n }, (_, i) => [`${key}${i + 1}`, [`${en} ${i + 1}`, `${ar} ${i + 1}`]]));
}

export const TASKS: Record<Task, TaskInfo> = {
  brain_mri: {
    name: ['Brain MRI', 'رنين الدماغ'],
    sample: 'brain',
    volume: true,
    sorted: true,
    roles: {
      t1c: ['T1 with contrast', 'T1 مع الصبغة'],
      flair: ['FLAIR', 'FLAIR'],
      t2: ['T2', 'T2'],
      t1: ['T1', 'T1'],
    },
  },
  ct: { name: ['CT scan', 'أشعة مقطعية CT'], sample: 'chest', volume: true, sorted: false, roles: numbered(6, 's', 'Series', 'السلسلة') },
  mammogram: {
    name: ['Mammogram', 'أشعة الثدي'],
    sample: 'breast',
    volume: false,
    sorted: true,
    roles: { cc: ['Top view (CC)', 'من الأعلى (CC)'], mlo: ['Side view (MLO)', 'من الجانب (MLO)'] },
  },
  lumbar_mri: {
    name: ['Lower back MRI', 'رنين أسفل الظهر'],
    sample: 'spine',
    volume: true,
    sorted: false,
    roles: { t2: ['T2, side slices', 'T2، مقاطع جانبية'] },
  },
  mri: { name: ['Other MRI', 'رنين آخر'], volume: true, sorted: false, roles: numbered(8, 's', 'Series', 'السلسلة') },
  xray: { name: ['X-ray', 'أشعة سينية'], volume: false, sorted: false, roles: numbered(4, 'i', 'Image', 'الصورة') },
};

export const PLACES = {
  right_front: ['front right', 'الأمامية اليمنى'], middle_front: ['front', 'الأمامية'], left_front: ['front left', 'الأمامية اليسرى'],
  right_centre: ['right', 'اليمنى'], middle_centre: ['middle', 'الوسطى'], left_centre: ['left', 'اليسرى'],
  right_back: ['back right', 'الخلفية اليمنى'], middle_back: ['back', 'الخلفية'], left_back: ['back left', 'الخلفية اليسرى'],
} as const satisfies Record<string, Text>;
export type Place = keyof typeof PLACES;
export const PLACE_IDS = Object.keys(PLACES) as [Place, ...Place[]];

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

/** These exams can be of any part of the body, so the part is written beside the name. */
export const isOpen = (task: Task) => task === 'ct' || task === 'mri' || task === 'xray';
const SHORT: Partial<Record<Task, Text>> = { ct: ['CT', 'أشعة مقطعية'], mri: ['MRI', 'رنين'], xray: ['X-ray', 'أشعة سينية'] };
const OF: Record<Body, Text> = {
  head: ['Head', 'للرأس'], neck: ['Neck', 'للرقبة'], chest: ['Chest', 'للصدر'], breast: ['Breast', 'للثدي'], abdomen: ['Abdomen', 'للبطن'],
  pelvis: ['Pelvis', 'للحوض'], spine: ['Spine', 'للعمود الفقري'], limb: ['Arm or leg', 'للأطراف'],
};

export function examOf(task: Task, body: Body | '' = ''): Text {
  const short = SHORT[task];
  return short && body ? [`${OF[body][0]} ${short[0]}`, `${short[1]} ${OF[body][1]}`] : TASKS[task].name;
}
/** A scan nobody renamed is called after its exam and the part of the body, in the reader's language. */
export const titleOf = (task: Task, title: string, body: Body | '' = ''): Text => ((TASKS[task].name as readonly string[]).includes(title) ? examOf(task, body) : [title, title]);

export const TASK_IDS = Object.keys(TASKS) as [Task, ...Task[]];
export const isTask = (value: string): value is Task => value in TASKS;

export interface Recorded {
  model: string;
  variants: { id: string; name: Text; description: Text; finding: Text }[]; // finding is what findingOf() says about the saved result. The first one is recommended
  why?: Text;
}

/** Results that were really produced once, on the open samples, and saved with the site. */
export const RECORDED: Partial<Record<Task, Recorded>> = {
  brain_mri: {
    model: 'BraTS SegResNet',
    why: ['As close to the doctors’ drawing here as reading 8 times, and faster.', 'قريب من رسم الأطباء هنا مثل قراءة 8 مرات، وأسرع.'],
    variants: [
      { id: 'fast', name: ['Read once', 'قراءة واحدة'], description: ['The model reads the scan once. The fastest.', 'النموذج يقرأ الأشعة مرة واحدة، وهذا الأسرع.'], finding: ['Possible tumour, 7.0 cm, front of the brain', 'ورم محتمل 7.0 سم في الجهة الأمامية من الدماغ'] },
      { id: 'careful', name: ['Read 8 times', '8 قراءات'], description: ['The model reads the scan 8 times and takes the average. Slower.', 'النموذج يقرأ الأشعة 8 مرات وياخذ المتوسط، وهذا أبطأ.'], finding: ['Possible tumour, 7.0 cm, front of the brain', 'ورم محتمل 7.0 سم في الجهة الأمامية من الدماغ'] },
      { id: 'reference', name: ['Drawn by doctors', 'رسم الأطباء'], description: ['Drawn by hand by the doctors who published the scan', 'رسمها بأيديهم الأطباء اللي نشروا الأشعة'], finding: ['Possible tumour, 7.0 cm, front left of the brain', 'ورم محتمل 7.0 سم في الجهة الأمامية اليسرى من الدماغ'] },
    ],
  },
  ct: {
    model: 'Expert reading',
    variants: [
      { id: 'reference', name: ['LIDC', 'LIDC'], description: ['Read by four radiologists, each on their own', 'قرأها أربعة أطباء أشعة، كل واحد لحاله'], finding: ['3 nodules in the lungs, the largest is 24 mm', '3 عقيدات في الرئة، أكبرها 24 مم'] },
    ],
  },
  mammogram: {
    model: 'Mammoscreen',
    why: ['Its makers built it to read with the three networks together.', 'مطوروه صمموه يقرأ 3 مرات بثلاث شبكات.'],
    variants: [
      { id: 'ensemble', name: ['Read 3 times', '3 قراءات'], description: ['Three networks read each image, then the average is taken', 'ثلاث شبكات تقرأ كل صورة وناخذ المتوسط'], finding: ['Suspicious, 62 of 100', 'اشتباه في الثدي، 62 من 100'] },
      { id: 'single', name: ['Read once', 'قراءة واحدة'], description: ['One network reads each image. Faster.', 'شبكة واحدة تقرأ كل صورة، وهذا أسرع'], finding: ['Suspicious, 74 of 100', 'اشتباه في الثدي، 74 من 100'] },
    ],
  },
  lumbar_mri: {
    model: 'Expert reading',
    variants: [
      { id: 'reference', name: ['SPIDER', 'SPIDER'], description: ['Graded by the doctors who published the scan', 'تقييم الأطباء اللي نشروا الأشعة'], finding: ['Changes in the discs \u2066L5/S1\u2069, \u2066L4/L5\u2069, \u2066L3/L4\u2069, \u2066L2/L3\u2069', 'تغيرات في الأقراص \u2066L5/S1\u2069، \u2066L4/L5\u2069، \u2066L3/L4\u2069، \u2066L2/L3\u2069'] },
    ],
  },
};
