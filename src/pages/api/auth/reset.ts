import { z } from 'zod';
import { endAllSessions } from '~/lib/auth';
import { sendCode, useCode } from '~/lib/codes';
import { emailHash } from '~/lib/contact';
import { hashPassword } from '~/lib/crypto';
import { allow, batch, one, sql } from '~/lib/db';
import * as fields from '~/lib/fields';
import { Problem, route } from '~/lib/http';

const find = async (email: string) => one<{ id: string }>(`SELECT id FROM users WHERE email = ? AND status != 'suspended'`, await emailHash(email));

/** Step 1: send a code. The answer is the same whether or not the account exists. */
export const POST = route({ access: 'public', body: z.object({ email: fields.email }) }, async ({ body, context }) => {
  if (!(await allow(`reset:${context.clientAddress}`, 10, 3_600_000))) throw new Problem(429, ['Too many tries. Try again in an hour.', 'محاولات كثيرة. حاول بعد ساعة.']);
  const user = await find(body.email);
  if (!user) return {};
  return sendCode({ id: user.id, email: body.email }, 'reset', context.locals.lang).catch((error) => {
    if (error instanceof Problem && error.code === 'no_email') throw error;
    console.error('reset email failed', error);
    return {};
  });
});

/** Step 2: use the code to set a new password. */
export const PUT = route(
  { access: 'public', body: z.object({ email: fields.email, code: fields.code, password: fields.password }) },
  async ({ body }) => {
    const user = await find(body.email);
    if (!user) throw new Problem(400, ['That code is wrong or too old.', 'الرمز غير صحيح أو انتهت صلاحيته.'], 'bad_code');
    await useCode(user.id, 'reset', body.code);
    await batch([
      // The code arrived by email, so the address is confirmed too.
      sql(`UPDATE users SET password_hash = ?, status = 'active' WHERE id = ?`, await hashPassword(body.password), user.id),
      endAllSessions(user.id),
    ]);
    return { next: '/signin' };
  },
);
