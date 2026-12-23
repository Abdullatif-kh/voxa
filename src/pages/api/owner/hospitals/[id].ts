import { z } from 'zod';
import { batch, one, sql } from '~/lib/db';
import { NOT_FOUND, Problem, route } from '~/lib/http';
import { PLANS } from '~/lib/plans';

const body = z.object({ plan: z.enum(['solo', 'clinic', 'hospital']).optional(), paused: z.boolean().optional() });

/** Changes the plan of a hospital, or pauses it. Pausing signs everyone out and deletes nothing. */
export const PATCH = route({ access: 'owner', body }, async ({ body, context }) => {
  const id = context.params.id!;
  const found = await one<{ doctors: number }>(`SELECT (SELECT COUNT(*) FROM users WHERE hospital_id = h.id AND status != 'suspended') AS doctors FROM hospitals h WHERE id = ? AND is_demo = 0`, id);
  if (!found) throw new Problem(404, NOT_FOUND, 'not_found');
  if (body.plan && found.doctors > PLANS[body.plan].doctors) throw new Problem(409, ['This hospital has more doctors than the plan allows.', 'عدد أطباء المستشفى أكبر من حد هذه الخطة.'], 'plan_limit');
  const now = Date.now();
  await batch([
    ...(body.plan ? [sql('UPDATE hospitals SET plan = ? WHERE id = ?', body.plan, id)] : []),
    ...(body.paused === undefined ? [] : [sql('UPDATE hospitals SET paused_at = ? WHERE id = ?', body.paused ? now : null, id)]),
    ...(body.paused ? [sql('DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE hospital_id = ?)', id)] : []),
    // The hospital sees what was done to it in its own activity list.
    sql(`INSERT INTO activity (hospital_id, user_name, action, target, created_at) VALUES (?, 'Voxa', ?, ?, ?)`, id, body.plan ? 'plan_changed' : body.paused ? 'paused' : 'opened', body.plan ?? '', now),
  ]);
});
