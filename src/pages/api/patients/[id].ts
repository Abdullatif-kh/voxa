import { deleteCaseFiles } from '~/lib/cases';
import { batch, logActivity, one, sql } from '~/lib/db';
import { NOT_FOUND, Problem, route } from '~/lib/http';

/** Forgets a patient: the file, every scan, result and report. */
export const DELETE = route({ access: 'admin' }, async ({ user, context }) => {
  const patient = await one<{ id: string; code: string }>('SELECT id, code FROM patients WHERE id = ? AND hospital_id = ?', context.params.id!, user.hospitalId);
  if (!patient) throw new Problem(404, NOT_FOUND, 'not_found');
  await deleteCaseFiles('c.patient_id', patient.id);
  await batch([
    sql('DELETE FROM cases WHERE patient_id = ?', patient.id),
    sql('DELETE FROM patients WHERE id = ?', patient.id),
    logActivity(user.hospitalId, user.name, 'patient_deleted', patient.code),
  ]);
  return { next: '/app/patients' };
});
