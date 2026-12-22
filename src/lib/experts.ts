/** What the specialists behind each open scan really recorded. Taken from the published data, not written by Voxa. */
import type { Task, Text } from './tasks';

export const EXPERTS: Partial<Record<Task, Text[]>> = {
  brain_mri: [
    ['Glioma, drawn by hand: 132.7 mL in all, 32.0 mL of it bright with contrast, 70.4 mL of swelling.', 'ورم دبقي رُسم يدويًا: 132.7 مل إجمالًا، منها 32.0 مل مضيئة مع الصبغة، و70.4 مل تورّم.'],
    ['Overlap between their drawing and the model: 86%. The model marks less of the swelling.', 'التطابق بين رسمهم والنموذج: 86%. النموذج يحدد تورّمًا أقل.'],
  ],
  mammogram: [
    ['Left breast, density 2 of 4. One mass with an irregular shape and a spiculated edge.', 'الثدي الأيسر، الكثافة 2 من 4. كتلة واحدة بشكل غير منتظم وحافة شعاعية.'],
    ['BI-RADS assessment 5. Proven malignant.', 'تقييم BI-RADS: 5. ثبت أنها خبيثة.'],
  ],
  ct: [
    ['Four radiologists read this scan on their own. All four marked the same three nodules. The sizes come from the area at least two of them drew.', 'قرأ الأشعة أربعة أطباء أشعة، كل واحد بمفرده، واتفقوا جميعًا على العقيدات الثلاث. المقاسات من المساحة التي رسمها طبيبان على الأقل.'],
    ['Suspicion of cancer, average of the four, from 1 to 5: nodule 1 is 4.3, nodule 2 is 3.8, nodule 3 is 3.8.', 'الاشتباه بالسرطان، متوسط الأربعة من 1 إلى 5: العقيدة الأولى 4.3، والثانية 3.8، والثالثة 3.8.'],
    ['Edge spikes, from 1 to 5: 2.8, 2.3 and 2.3. All three are solid.', 'أشواك الحافة من 1 إلى 5: ‏2.8 و2.3 و2.3. والثلاث صلبة.'],
  ],
};
