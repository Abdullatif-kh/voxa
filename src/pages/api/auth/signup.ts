import { z } from 'zod';
import { startSession } from '~/lib/auth';
import { codesWork, sendCode } from '~/lib/codes';
import { emailHash, seal } from '~/lib/contact';
import { hashPassword, newId } from '~/lib/crypto';
import { allow, batch, logActivity, one, sql } from '~/lib/db';
import { allReaders } from '~/lib/models';
import * as fields from '~/lib/fields';
import { Problem, route } from '~/lib/http';

const body = z
  .object({
    kind: z.enum(['hospital', 'individual']),
    hospital: z.string().trim().max(120).default(''),
    name: fields.name,
    email: fields.email,
    phone: fields.phone,
    password: fields.password,
  })
  .refine((v) => v.kind === 'individual' || v.hospital.length >= 2, { path: ['hospital'] });

export const POST = route({ access: 'public', body }, async ({ body, context }) => {
  const { lang } = context.locals;
  if (!(await allow(`signup:${context.clientAddress}`, 10, 3_600_000)))
    throw new Problem(429, ['Too many new accounts. Try again in an hour.', 'محاولات كثيرة. حاول بعد ساعة.']);

  const existing = await one<{ id: string }>('SELECT id FROM users WHERE email = ?', await emailHash(body.email));
  if (existing) throw new Problem(409, ['This email already has an account. Sign in instead.', 'هذا البريد مسجل. سجل الدخول بدلا من ذلك.'], 'email_taken');

  const now = Date.now();
  const hospitalId = newId('hos');
  const user = { id: newId('usr'), email: body.email };
  const confirm = codesWork();
  const plan = body.kind === 'individual' ? 'solo' : 'clinic';
  await batch([
    sql('INSERT INTO hospitals (id, name, kind, plan, created_at) VALUES (?, ?, ?, ?, ?)', hospitalId, body.kind === 'hospital' ? body.hospital : body.name, body.kind, plan, now),
    ...allReaders(hospitalId, now), // two open models are ready from the first day
    sql(`INSERT INTO users (id, hospital_id, name, email, email_sealed, phone, password_hash, role, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'admin', ?, ?)`,
      user.id, hospitalId, body.name, await emailHash(body.email), await seal(body.email), await seal(body.phone), await hashPassword(body.password), confirm ? 'pending' : 'active', now),
    logActivity(hospitalId, body.name, 'signed_up'),
  ]);
  await startSession(context.cookies, user.id, context.url.protocol === 'https:');
  if (!confirm) return { next: '/app' };
  // The account exists even if the email fails, and the next page can send the code again.
  const sent = await sendCode(user, 'verify', lang).catch((error) => {
    console.error('verification email failed', error);
    return { unsent: true };
  });
  return { ...sent, next: '/verify' };
});
