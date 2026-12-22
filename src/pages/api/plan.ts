import { z } from 'zod';
import { batch, logActivity, one, sql } from '~/lib/db';
import { Problem, route } from '~/lib/http';
import { PLANS } from '~/lib/plans';

/** Switches the plan. This is a prototype: nothing is charged. */
export const PUT = route({ access: 'admin', body: z.object({ plan: z.enum(['solo', 'clinic', 'hospital']) }) }, async ({ body, user }) => {
  const members = await one<{ n: number }>(`SELECT COUNT(*) AS n FROM users WHERE hospital_id = ? AND status != 'suspended'`, user.hospitalId);
  if ((members?.n ?? 0) > PLANS[body.plan].doctors) throw new Problem(409, ['You have more doctors than this plan allows.', 'عدد أطبائك أكبر من حد هذه الخطة.'], 'plan_limit');
  await batch([sql('UPDATE hospitals SET plan = ? WHERE id = ?', body.plan, user.hospitalId), logActivity(user.hospitalId, user.name, 'plan_changed', body.plan)]);
});
