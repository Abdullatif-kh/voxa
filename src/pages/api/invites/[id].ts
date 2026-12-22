import { batch, logActivity, one, sql } from '~/lib/db';
import { NOT_FOUND, Problem, route } from '~/lib/http';

export const DELETE = route({ access: 'admin' }, async ({ user, context }) => {
  const invite = await one<{ id: string; name: string }>('SELECT id, name FROM invites WHERE id = ? AND hospital_id = ?', context.params.id!, user.hospitalId);
  if (!invite) throw new Problem(404, NOT_FOUND, 'not_found');
  await batch([sql('DELETE FROM invites WHERE id = ?', invite.id), logActivity(user.hospitalId, user.name, 'invite_cancelled', invite.name)]);
});
