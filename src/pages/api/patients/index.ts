import { newFile } from '~/lib/cases';
import { all, batch, logActivity } from '~/lib/db';
import * as fields from '~/lib/fields';
import { route } from '~/lib/http';

/** Finds health files of this hospital while the doctor types a number or a name. */
export const GET = route({ access: 'doctor' }, async ({ user, context }) => {
  const text = (context.url.searchParams.get('q') ?? '').trim().slice(0, 40).replace(/[\\%_]/g, '\\$&');
  return all<{ id: string; code: string; name: string; scans: number }>(
    `SELECT p.id, p.code, p.name, COUNT(c.id) AS scans FROM patients p LEFT JOIN cases c ON c.patient_id = p.id
     WHERE p.hospital_id = ? AND p.code || ' ' || p.name LIKE ? ESCAPE '\\' GROUP BY p.id ORDER BY IFNULL(MAX(c.created_at), p.created_at) DESC LIMIT 6`,
    user.hospitalId, `%${text}%`,
  );
});

/** Adds a health file. Only the hospital does this. Its doctors choose from the files that are there. */
export const POST = route({ access: 'admin', body: fields.patient }, async ({ body, user }) => {
  const patient = await newFile(user, body);
  await batch([logActivity(user.hospitalId, user.name, 'patient_added', patient.code)]);
  return patient;
});
