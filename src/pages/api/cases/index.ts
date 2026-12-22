import { z } from 'zod';
import { checkScanLimit, patientFor, recordedRun } from '~/lib/cases';
import { newId } from '~/lib/crypto';
import { batch, logActivity, sql } from '~/lib/db';
import { notInDemo } from '~/lib/demo';
import * as fields from '~/lib/fields';
import { route } from '~/lib/http';
import { RECORDED, TASK_IDS, TASKS } from '~/lib/tasks';

const body = z.object({
  task: z.enum(TASK_IDS),
  sample: z.boolean().default(false),
  patient: fields.patientCode.optional(),
});

/** Starts a case. A sample is read at once. An upload gets its files next, then a run. */
export const POST = route({ access: 'doctor', body }, async ({ body, user, context }) => {
  const recorded = body.sample ? RECORDED[body.task] : undefined;
  if (!recorded) notInDemo(user);
  await checkScanLimit(user);
  const id = newId('cas');
  const now = Date.now();
  const title = TASKS[body.task].name[context.locals.lang === 'ar' ? 1 : 0];
  const patient = body.patient ? await patientFor(user.hospitalId, body.patient) : null;
  await batch([
    sql('INSERT INTO cases (id, hospital_id, doctor_id, patient_id, title, task, sample, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      id, user.hospitalId, user.id, patient, title, body.task, recorded ? TASKS[body.task].sample! : null, now, now),
    ...(recorded ? [recordedRun(id, body.task, recorded.variants[0]!.id).statement] : []),
    logActivity(user.hospitalId, user.name, 'case_created', title),
  ]);
  return { id, next: `/app/cases/${id}` };
});
