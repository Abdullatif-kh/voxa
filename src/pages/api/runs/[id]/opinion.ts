import { z } from 'zod';
import { getCase } from '~/lib/cases';
import { batch, logActivity, one, sql } from '~/lib/db';
import * as fields from '~/lib/fields';
import { NOT_FOUND, Problem, route } from '~/lib/http';

const body = z.object({ verdict: z.enum(['agree', 'partly', 'disagree']), note: fields.note.default('') });

/** The doctor's answer to the model. */
export const PUT = route({ access: 'doctor', body }, async ({ body, user, context }) => {
  const row = await one<{ id: string; case_id: string; status: string }>('SELECT id, case_id, status FROM runs WHERE id = ?', context.params.id!);
  if (!row || row.status !== 'done') throw new Problem(404, NOT_FOUND, 'not_found');
  const item = await getCase(user, row.case_id, 'write');
  await batch([
    sql(`INSERT INTO opinions (run_id, doctor_id, verdict, note, updated_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (run_id) DO UPDATE SET verdict = excluded.verdict, note = excluded.note, updated_at = excluded.updated_at`,
      row.id, user.id, body.verdict, body.note, Date.now()),
    logActivity(user.hospitalId, user.name, 'opinion_saved', item.title),
  ]);
});
