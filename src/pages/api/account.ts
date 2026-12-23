import { z } from 'zod';
import { endAllSessions, startSession } from '~/lib/auth';
import { contactOf, seal } from '~/lib/contact';
import { checkPassword, hashPassword } from '~/lib/crypto';
import { allow, batch, one, run, sql } from '~/lib/db';
import { notInDemo } from '~/lib/demo';
import * as fields from '~/lib/fields';
import { Problem, route } from '~/lib/http';

/** The person's own email and phone, for the settings window. */
export const GET = route({ access: 'doctor' }, ({ user }) => contactOf(user.id));

export const PATCH = route({ access: 'doctor', body: z.object({ name: fields.name, phone: fields.phone.or(z.literal('')) }) }, async ({ body, user }) => {
  await run('UPDATE users SET name = ?, phone = ? WHERE id = ?', body.name, await seal(body.phone), user.id);
});

/** A new password signs out every other device. */
export const PUT = route({ access: 'doctor', body: z.object({ current: z.string().min(1).max(200), password: fields.password }) }, async ({ body, user, context }) => {
  notInDemo(user);
  if (!(await allow(`password:${user.id}`, 8, 900_000))) throw new Problem(429, ['Too many tries. Wait 15 minutes.', 'محاولات كثيرة. انتظر 15 دقيقة.']);
  const row = await one<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = ?', user.id);
  if (!(await checkPassword(body.current, row!.password_hash))) throw new Problem(403, ['Your current password is wrong.', 'كلمة المرور الحالية غير صحيحة.'], 'bad_login');
  await batch([sql('UPDATE users SET password_hash = ? WHERE id = ?', await hashPassword(body.password), user.id), endAllSessions(user.id)]);
  await startSession(context.cookies, user.id, context.url.protocol === 'https:');
});
