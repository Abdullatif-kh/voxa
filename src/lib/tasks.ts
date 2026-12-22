/** What each kind of scan is called, and which images it is made of. */
export type Task = 'brain_mri' | 'mammogram' | 'lumbar_mri';
export type Text = readonly [en: string, ar: string];

export interface TaskInfo {
  name: Text;
  sample: string;
  roles: Record<string, Text>;
  volume: boolean;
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
};

export const isTask = (value: string): value is Task => value in TASKS;

export interface Recorded {
  model: string;
  variants: { id: string; name: Text; description: Text }[];
}

/** Results that were really produced once, on the open samples, and saved with the site. */
export const RECORDED: Record<Task, Recorded> = {
  brain_mri: {
    model: 'BraTS SegResNet',
    variants: [
      { id: 'fast', name: ['Fast', 'سريع'], description: ['Reads the scan once', 'يقرأ الأشعة مرة واحدة'] },
      { id: 'careful', name: ['Careful', 'متأنٍ'], description: ['Reads it eight times and averages the answers', 'يقرؤها ثماني مرات ويأخذ المتوسط'] },
    ],
  },
  mammogram: {
    model: 'Mammoscreen',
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
