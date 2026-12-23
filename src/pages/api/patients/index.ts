import { all } from '~/lib/db';
import { route } from '~/lib/http';

/** Suggests patient files of this hospital while the doctor types a number or a name. */
export const GET = route({ access: 'doctor' }, async ({ user, context }) => {
  const text = (context.url.searchParams.get('q') ?? '').trim().slice(0, 40).replace(/[\\%_]/g, '\\$&');
  return all<{ code: string; name: string; scans: number }>(
    `SELECT p.code, p.name, COUNT(c.id) AS scans FROM patients p LEFT JOIN cases c ON c.patient_id = p.id
     WHERE p.hospital_id = ? AND p.code || ' ' || p.name LIKE ? ESCAPE '\\' GROUP BY p.id ORDER BY p.created_at DESC LIMIT 5`,
    user.hospitalId, `%${text}%`,
  );
});
