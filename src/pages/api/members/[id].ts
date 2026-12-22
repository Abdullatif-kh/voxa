import { z } from 'zod';
import { endAllSessions } from '~/lib/auth';
import { batch, logActivity, one, sql } from '~/lib/db';
import { NOT_FOUND, Problem, route } from '~/lib/http';

const body = z.object({ role: z.enum(['admin', 'doctor']).optional(), status: z.enum(['active', 'suspended']).optional() });

export const PATCH = route({ access: 'admin', body }, async ({ body, user, context }) => {
  const member = await one<{ id: string; name: string; role: string; status: string }>('SELECT id, name, role, status FROM users WHERE id = ? AND hospital_id = ?', context.params.id!, user.hospitalId);
  if (!member) throw new Problem(404, NOT_FOUND, 'not_found');
  if (member.id === user.id) throw new Problem(409, ['Another admin must change your own access.', 'صلاحياتك يغيّرها مدير آخر.'], 'self');
  if (member.status === 'pending') throw new Problem(409, NOT_FOUND);
  await batch([
    sql('UPDATE users SET role = ?, status = ? WHERE id = ?', body.role ?? member.role, body.status ?? member.status, member.id),
    ...(body.status === 'suspended' ? [endAllSessions(member.id)] : []),
    logActivity(user.hospitalId, user.name, 'member_changed', member.name),
  ]);
});
