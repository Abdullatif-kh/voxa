import { z } from 'zod';
import { emailHash, seal } from '~/lib/contact';
import { newId, randomToken, sha256 } from '~/lib/crypto';
import { batch, logActivity, one, sql } from '~/lib/db';
import * as fields from '~/lib/fields';
import { Problem, route } from '~/lib/http';
import { localPath } from '~/lib/i18n';
import { PLANS } from '~/lib/plans';

const WEEK = 604_800_000;

/** Creates an account link for a doctor. The link is shown once, for the admin to send. */
export const POST = route({ access: 'admin', body: z.object({ name: fields.name, email: fields.email, role: z.enum(['admin', 'doctor']) }) }, async ({ body, user, context }) => {
  const now = Date.now();
  const email = await emailHash(body.email);
  const taken = await one('SELECT 1 FROM users WHERE email = ?', email);
  if (taken) throw new Problem(409, ['This email already has an account.', 'هذا البريد لديه حساب.'], 'email_taken');
  const seats = await one<{ n: number }>(
    `SELECT (SELECT COUNT(*) FROM users WHERE hospital_id = ?1 AND status != 'suspended') + (SELECT COUNT(*) FROM invites WHERE hospital_id = ?1 AND expires_at > ?2 AND email != ?3) AS n`,
    user.hospitalId, now, email);
  if ((seats?.n ?? 0) >= PLANS[user.plan].doctors) throw new Problem(402, ['Your plan has no free places for doctors.', 'لا توجد مقاعد متبقية للأطباء في خطتك.'], 'plan_limit');

  const token = randomToken();
  await batch([
    sql('DELETE FROM invites WHERE hospital_id = ? AND email = ?', user.hospitalId, email),
    sql('INSERT INTO invites (id, token_hash, hospital_id, name, email, email_sealed, role, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      newId('inv'), await sha256(token), user.hospitalId, body.name, email, await seal(body.email), body.role, now, now + WEEK),
    logActivity(user.hospitalId, user.name, 'member_invited', body.name),
  ]);
  return { link: `${context.url.origin}${localPath(context.locals.lang, `/join/${token}`)}` };
});
