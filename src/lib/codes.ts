/** Six-digit email codes, for confirming an address and for resetting a password. */
import { env } from 'cloudflare:workers';
import { batch, one, run, sql } from './db';
import { randomCode, sameText, sha256 } from './crypto';
import { Problem } from './http';
import type { Lang } from './i18n';

type Purpose = 'verify' | 'reset';
const MINUTE = 60_000;

/** Cloudflare sends the email, or Resend when RESEND_KEY is set. */
const canSend = () => Boolean(env.EMAIL_FROM && (env.RESEND_KEY || env.EMAIL));

/** False on a site without an email service. Accounts then open at once, and a password cannot be reset by email. */
export const codesWork = () => canSend() || env.SHOW_CODES === 'true';

async function email(to: string, code: string, purpose: Purpose, lang: Lang) {
  const ar = lang === 'ar';
  const subject = purpose === 'verify'
    ? (ar ? `رمز فوكسا: ${code}` : `Your Voxa code: ${code}`)
    : (ar ? `رمز تغيير كلمة المرور: ${code}` : `Your Voxa password code: ${code}`);
  const line = ar ? 'الرمز يشتغل 15 دقيقة. إذا ما طلبته، تجاهل هذه الرسالة.' : 'It works for 15 minutes. If you did not ask for it, ignore this email.';
  const content = {
    subject,
    text: `${code}\n\n${line}`,
    html: `<div dir="${ar ? 'rtl' : 'ltr'}" style="font-family:Arial,sans-serif;color:#0B1220"><p style="font-size:36px;letter-spacing:6px;font-weight:bold;margin:24px 0">${code}</p><p style="font-size:16px">${line}</p></div>`,
  };
  if (!env.RESEND_KEY) return void (await env.EMAIL.send({ to, from: { email: env.EMAIL_FROM, name: 'Voxa' }, ...content }));
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: `Bearer ${env.RESEND_KEY}`, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(20_000),
    body: JSON.stringify({ from: `Voxa <${env.EMAIL_FROM}>`, to: [to], ...content }),
  });
  if (!response.ok) throw new Error(`The email service answered ${response.status}.`);
}

/** Sends a new code. Returns it only in local work, where SHOW_CODES is on and no email leaves the machine. */
export async function sendCode(user: { id: string; email: string }, purpose: Purpose, lang: Lang): Promise<{ shown?: string }> {
  const show = env.SHOW_CODES === 'true';
  if (!codesWork())
    throw new Problem(503, ['Email is not set up on this site yet.', 'البريد باقي ما انضبط في هذا الموقع.'], 'no_email');
  const last = await one<{ sent_at: number }>('SELECT sent_at FROM codes WHERE user_id = ? AND purpose = ?', user.id, purpose);
  if (last && Date.now() - last.sent_at < MINUTE / 2)
    throw new Problem(429, ['Wait 30 seconds before asking for another code.', 'انتظر 30 ثانية قبل طلب رمز آخر.'], 'too_soon');
  const code = randomCode();
  const now = Date.now();
  await run(
    `INSERT INTO codes (user_id, purpose, code_hash, attempts, sent_at, expires_at) VALUES (?, ?, ?, 0, ?, ?)
     ON CONFLICT (user_id, purpose) DO UPDATE SET code_hash = excluded.code_hash, attempts = 0, sent_at = excluded.sent_at, expires_at = excluded.expires_at`,
    user.id, purpose, await sha256(`${user.id}:${code}`), now, now + 15 * MINUTE,
  );
  if (canSend()) await email(user.email, code, purpose, lang);
  return show && !canSend() ? { shown: code } : {};
}

/** Checks a code and uses it up. Five wrong tries make it useless. */
export async function useCode(userId: string, purpose: Purpose, code: string): Promise<void> {
  const wrong = new Problem(400, ['That code is wrong or too old.', 'الرمز غلط أو انتهى وقته.'], 'bad_code');
  const row = await one<{ code_hash: string }>(
    `UPDATE codes SET attempts = attempts + 1 WHERE user_id = ? AND purpose = ? AND attempts < 5 AND expires_at > ? RETURNING code_hash`,
    userId, purpose, Date.now(),
  );
  if (!row || !sameText(row.code_hash, await sha256(`${userId}:${code}`))) throw wrong;
  await batch([sql('DELETE FROM codes WHERE user_id = ? AND purpose = ?', userId, purpose)]);
}
