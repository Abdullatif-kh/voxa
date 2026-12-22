import { z } from 'zod';
import { deleteCaseFiles, getCase, patientFor } from '~/lib/cases';
import { batch, logActivity, run, sql } from '~/lib/db';
import * as fields from '~/lib/fields';
import { route } from '~/lib/http';

const body = z.object({ title: fields.title.optional(), patient: fields.patientCode.nullable().optional() });

export const PATCH = route({ access: 'doctor', body }, async ({ body, user, context }) => {
  const item = await getCase(user, context.params.id!, 'write');
  if (body.title) await run('UPDATE cases SET title = ? WHERE id = ?', body.title, item.id);
  if (body.patient !== undefined) {
    const patient = body.patient && (await patientFor(user.hospitalId, body.patient));
    await batch([
      sql('UPDATE cases SET patient_id = ? WHERE id = ?', patient, item.id),
      logActivity(user.hospitalId, user.name, 'patient_linked', body.patient ?? ''),
    ]);
    return { patientId: patient };
  }
});

export const DELETE = route({ access: 'doctor' }, async ({ user, context }) => {
  const item = await getCase(user, context.params.id!, 'write');
  await deleteCaseFiles('c.id', item.id);
  await batch([sql('DELETE FROM cases WHERE id = ?', item.id), logActivity(user.hospitalId, user.name, 'case_deleted', item.title)]);
  return { next: '/app' };
});
