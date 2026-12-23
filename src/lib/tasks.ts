/** What each kind of scan is called, and which images it is made of. */
export type Task = 'brain_mri' | 'ct' | 'mammogram' | 'lumbar_mri' | 'mri' | 'xray';
export type Text = readonly [en: string, ar: string];

export interface TaskInfo {
  name: Text;
  sample?: string; // the folder of its open scan
  roles: Record<string, Text>;
  volume: boolean;
}

function numbered(n: number, key: string, en: string, ar: string): Record<string, Text> {
  return Object.fromEntries(Array.from({ length: n }, (_, i) => [`${key}${i + 1}`, [`${en} ${i + 1}`, `${ar} ${i + 1}`]]));
}

export const TASKS: Record<Task, TaskInfo> = {
  brain_mri: {
    name: ['Brain MRI', 'رنين الدماغ'],
    sample: 'brain',
    volume: true,
    roles: {
      t1c: ['T1 with contrast', 'T1 مع الصبغة'],
      flair: ['FLAIR', 'FLAIR'],
      t2: ['T2', 'T2'],
      t1: ['T1', 'T1'],
    },
  },
  ct: { name: ['CT scan', 'أشعة مقطعية CT'], sample: 'chest', volume: true, roles: numbered(6, 's', 'Series', 'السلسلة') },
  mammogram: {
    name: ['Mammogram', 'أشعة الثدي'],
    sample: 'breast',
    volume: false,
    roles: { cc: ['Top view (CC)', 'من الأعلى (CC)'], mlo: ['Side view (MLO)', 'من الجانب (MLO)'] },
  },
  lumbar_mri: {
    name: ['Lower back MRI', 'رنين أسفل الظهر'],
    sample: 'spine',
    volume: true,
    roles: { t2: ['T2, side slices', 'T2، مقاطع جانبية'] },
  },
  mri: { name: ['Other MRI', 'رنين آخر'], volume: true, roles: numbered(8, 's', 'Series', 'السلسلة') },
  xray: { name: ['X-ray', 'أشعة سينية'], volume: false, roles: numbered(4, 'i', 'Image', 'الصورة') },
};

/** A scan nobody renamed is called after its exam, in the reader's language. */
export const titleOf = (task: Task, title: string): Text => ((TASKS[task].name as readonly string[]).includes(title) ? TASKS[task].name : [title, title]);

export const TASK_IDS = Object.keys(TASKS) as [Task, ...Task[]];
export const isTask = (value: string): value is Task => value in TASKS;

export interface Recorded {
  model: string;
  variants: { id: string; name: Text; description: Text }[]; // the first one is recommended
  why?: Text;
}

/** Results that were really produced once, on the open samples, and saved with the site. */
export const RECORDED: Partial<Record<Task, Recorded>> = {
  brain_mri: {
    model: 'BraTS SegResNet',
    why: ['As close to the specialists here as the careful version, and faster.', 'قريب من رسم المختصين هنا مثل النسخة المتأنية، وأسرع منها.'],
    variants: [
      { id: 'fast', name: ['Fast', 'سريع'], description: ['Reads the scan once', 'يقرأ الأشعة مرة واحدة'] },
      { id: 'careful', name: ['Careful', 'متأنٍ'], description: ['Reads it eight times and averages the answers', 'يقرؤها ثماني مرات ويأخذ المتوسط'] },
      { id: 'reference', name: ['Specialists', 'المختصون'], description: ['Drawn by hand by the specialists who published the scan', 'رسمها يدويًا المختصون الذين نشروا الأشعة'] },
    ],
  },
  ct: {
    model: 'Expert reading',
    variants: [
      { id: 'reference', name: ['LIDC', 'LIDC'], description: ['Read by four radiologists, each on their own', 'قرأها أربعة أطباء أشعة، كل واحد بمفرده'] },
    ],
  },
  mammogram: {
    model: 'Mammoscreen',
    why: ['Its makers built it to read with the three networks together.', 'صمّمه مطوّروه ليقرأ بالشبكات الثلاث معًا.'],
    variants: [
      { id: 'ensemble', name: ['Full', 'كامل'], description: ['Three networks read each image', 'ثلاث شبكات تقرأ كل صورة'] },
      { id: 'single', name: ['Quick', 'سريع'], description: ['One network reads each image', 'شبكة واحدة تقرأ كل صورة'] },
    ],
  },
  lumbar_mri: {
    model: 'Expert reading',
    variants: [
      { id: 'reference', name: ['SPIDER', 'SPIDER'], description: ['Graded by the specialists who published the scan', 'تقييم المختصين الذين نشروا الأشعة'] },
    ],
  },
};
