import { z } from 'zod';
import { checkScanLimit, patientFor } from '~/lib/cases';
import { newId } from '~/lib/crypto';
import { batch, logActivity, sql } from '~/lib/db';
import * as fields from '~/lib/fields';
import { route } from '~/lib/http';
import { BODY_IDS } from '~/lib/recommend';
import { TASK_IDS, TASKS } from '~/lib/tasks';

const body = z.object({
  task: z.enum(TASK_IDS),
  patient: fields.id, // the health file comes first, so no scan is ever without one
  // What the files said about the scan. It helps to recommend a model.
  body: z.enum(BODY_IDS).optional(),
  slice: z.number().positive().max(100).optional(),
});

/** Starts a case. It gets its files next, then a run. */
export const POST = route({ access: 'doctor', body }, async ({ body, user, context }) => {
  await checkScanLimit(user);
  const id = newId('cas');
  const now = Date.now();
  const title = TASKS[body.task].name[context.locals.lang === 'ar' ? 1 : 0];
  const patient = await patientFor(user, body.patient);
  await batch([
    sql('INSERT INTO cases (id, hospital_id, doctor_id, patient_id, title, task, body, slice_mm, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      id, user.hospitalId, user.id, patient.id, title, body.task, body.body ?? '', body.slice ?? null, now, now),
    logActivity(user.hospitalId, user.name, 'case_created', title),
  ]);
  return { id, next: `/app/cases/${id}` };
});
