import { z } from 'zod';
import { startSession } from '~/lib/auth';
import { seal } from '~/lib/contact';
import { hashPassword, newId, sha256 } from '~/lib/crypto';
import { batch, logActivity, one, run, sql } from '~/lib/db';
import * as fields from '~/lib/fields';
import { Problem, route } from '~/lib/http';

/** Turns an invitation into an account. The link is used up first, so it works only once. */
export const POST = route({ access: 'public', body: z.object({ token: z.string().max(100), name: fields.name, phone: fields.phone, password: fields.password }) }, async ({ body, context }) => {
  const invite = await one<{ hospital_id: string; email: string; email_sealed: string; role: string }>(
    'DELETE FROM invites WHERE token_hash = ? AND expires_at > ? RETURNING hospital_id, email, email_sealed, role', await sha256(body.token), Date.now());
  if (!invite) throw new Problem(410, ['This invitation is no longer valid. Ask your hospital for a new one.', 'هذه الدعوة لم تعد صالحة. اطلب دعوة جديدة من المستشفى.'], 'bad_invite');
  if (await one('SELECT 1 FROM users WHERE email = ?', invite.email)) throw new Problem(409, ['This email already has an account.', 'هذا البريد لديه حساب.'], 'email_taken');
  const id = newId('usr');
  await batch([
    sql(`INSERT INTO users (id, hospital_id, name, email, email_sealed, phone, password_hash, role, status, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
      id, invite.hospital_id, body.name, invite.email, invite.email_sealed, await seal(body.phone), await hashPassword(body.password), invite.role, Date.now(), Date.now()),
    logActivity(invite.hospital_id, body.name, 'member_joined'),
  ]);
  await run('DELETE FROM limits WHERE key = ?', `signin:${invite.email}`);
  await startSession(context.cookies, id, context.url.protocol === 'https:');
  return { next: '/app' };
});
