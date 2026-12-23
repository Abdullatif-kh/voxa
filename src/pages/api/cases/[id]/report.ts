import { z } from 'zod';
import { getCase } from '~/lib/cases';
import { batch, logActivity, sql } from '~/lib/db';
import { Problem, route } from '~/lib/http';

const body = z.object({ body: z.string().trim().min(1).max(20_000), sign: z.boolean().default(false), amend: z.boolean().default(false) });

/** Saves the report. Signing it locks the scan. `amend` signs a changed report, and keeps the one that was signed before. */
export const PUT = route({ access: 'doctor', body }, async ({ body, user, context }) => {
  const now = Date.now();
  if (body.amend) {
    const item = await getCase(user, context.params.id!, 'read');
    if (item.doctor_id !== user.id) throw new Problem(403, ['Only the doctor of this scan can change its report.', 'طبيب هذه الأشعة بس هو اللي يعدل تقريرها.'], 'not_owner');
    if (!item.signed_at) throw new Problem(409, ['This report is not signed yet.', 'هذا التقرير باقي ما انوقع.'], 'not_signed');
    await batch([
      sql('INSERT INTO report_versions (case_id, body, signed_by, signed_at) SELECT case_id, body, signed_by, signed_at FROM reports WHERE case_id = ? AND signed_at IS NOT NULL', item.id),
      sql('UPDATE reports SET body = ?, updated_at = ?, signed_by = ?, signed_at = ? WHERE case_id = ?', body.body, now, user.name, now, item.id),
      sql('UPDATE cases SET updated_at = ? WHERE id = ?', now, item.id),
      logActivity(user.hospitalId, user.name, 'report_changed', item.title),
    ]);
    return { signedAt: now };
  }
  const item = await getCase(user, context.params.id!, 'write');
  if (body.sign && !item.patient_id) throw new Problem(409, ['Add the health file before you sign.', 'أضف الملف الصحي قبل التوقيع.'], 'no_patient');
  await batch([
    // The WHERE keeps a signed report safe even if two requests arrive together.
    sql(`INSERT INTO reports (case_id, body, updated_at, signed_by, signed_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (case_id) DO UPDATE SET body = excluded.body, updated_at = excluded.updated_at, signed_by = excluded.signed_by, signed_at = excluded.signed_at
         WHERE reports.signed_at IS NULL`,
      item.id, body.body, now, body.sign ? user.name : null, body.sign ? now : null),
    sql('UPDATE cases SET updated_at = ? WHERE id = ?', now, item.id),
    ...(body.sign ? [logActivity(user.hospitalId, user.name, 'report_signed', item.title)] : []),
  ]);
  return { signedAt: body.sign ? now : null };
});
