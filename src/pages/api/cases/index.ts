import { z } from 'zod';
import { checkScanLimit, patientFor, recordedRun } from '~/lib/cases';
import { newId } from '~/lib/crypto';
import { batch, logActivity, sql } from '~/lib/db';
import { notInDemo } from '~/lib/demo';
import * as fields from '~/lib/fields';
import { route } from '~/lib/http';
import { BODY_IDS } from '~/lib/recommend';
import { RECORDED, TASK_IDS, TASKS } from '~/lib/tasks';

const body = z.object({
  task: z.enum(TASK_IDS),
  sample: z.boolean().default(false),
  patient: fields.patient.optional(),
  // What the files said about the scan. It helps to recommend a model.
  body: z.enum(BODY_IDS).optional(),
  slice: z.number().positive().max(100).optional(),
});

/** Starts a case. A sample is read at once. An upload gets its files next, then a run. */
export const POST = route({ access: 'doctor', body }, async ({ body, user, context }) => {
  const recorded = body.sample ? RECORDED[body.task] : undefined;
  if (!recorded) notInDemo(user);
  await checkScanLimit(user);
  const id = newId('cas');
  const now = Date.now();
  const title = TASKS[body.task].name[context.locals.lang === 'ar' ? 1 : 0];
  const patient = body.patient ? await patientFor(user, body.patient) : null;
  await batch([
    sql('INSERT INTO cases (id, hospital_id, doctor_id, patient_id, title, task, sample, body, slice_mm, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      id, user.hospitalId, user.id, patient?.id ?? null, title, body.task, recorded ? TASKS[body.task].sample! : null, body.body ?? '', body.slice ?? null, now, now),
    ...(recorded ? [recordedRun(id, body.task, recorded.variants[0]!.id).statement] : []),
    logActivity(user.hospitalId, user.name, 'case_created', title),
  ]);
  return { id, next: `/app/cases/${id}` };
});
