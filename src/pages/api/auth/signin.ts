import { z } from 'zod';
import { startSession } from '~/lib/auth';
import { codesWork } from '~/lib/codes';
import { emailHash } from '~/lib/contact';
import { checkPassword, DUMMY_HASH } from '~/lib/crypto';
import { allow, batch, logActivity, one, run, sql } from '~/lib/db';
import * as fields from '~/lib/fields';
import { Problem, route } from '~/lib/http';

interface Row { id: string; name: string; password_hash: string; status: string; hospital_id: string; paused_at: number | null }

export const POST = route({ access: 'public', body: z.object({ email: fields.email, password: z.string().min(1).max(200) }) }, async ({ body, context }) => {
  const email = await emailHash(body.email);
  const key = `signin:${email}`;
  if (!(await allow(key, 8, 900_000)) || !(await allow(`signin-ip:${context.clientAddress}`, 60, 900_000)))
    throw new Problem(429, ['Too many tries. Wait 15 minutes, then try again.', 'محاولات كثيرة. انتظر 15 دقيقة ثم حاول مرة أخرى.']);

  const user = await one<Row>('SELECT u.id, u.name, u.password_hash, u.status, u.hospital_id, h.paused_at FROM users u JOIN hospitals h ON h.id = u.hospital_id WHERE u.email = ?', email);
  const correct = await checkPassword(body.password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !correct) throw new Problem(401, ['The email or password is wrong.', 'البريد أو كلمة المرور غلط.'], 'bad_login');
  if (user.status === 'suspended')
    throw new Problem(403, ['This account is paused. Ask your hospital admin.', 'هذا الحساب موقوف. تواصل مع مدير المستشفى.'], 'suspended');

  if (user.paused_at) throw new Problem(403, ['Your hospital’s account is paused.', 'حساب مستشفاك موقوف حاليا.'], 'paused');

  const waiting = user.status === 'pending' && codesWork();
  await run('DELETE FROM limits WHERE key = ?', key);
  await startSession(context.cookies, user.id, context.url.protocol === 'https:');
  await batch([
    sql('UPDATE users SET last_seen_at = ?, status = ? WHERE id = ?', Date.now(), waiting ? 'pending' : 'active', user.id),
    sql('DELETE FROM sessions WHERE expires_at < ?', Date.now()),
    logActivity(user.hospital_id, user.name, 'signed_in'),
  ]);
  return { next: waiting ? '/verify' : '/app' };
});
