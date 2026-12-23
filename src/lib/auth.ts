import type { AstroCookies } from 'astro';
import { one, run, sql } from './db';
import { randomToken, sha256 } from './crypto';
import type { PlanId } from './plans';

const COOKIE = 'voxa_session';
const LIFETIME = 1000 * 60 * 60 * 24 * 14;

export interface SessionUser {
  id: string;
  name: string;
  role: 'admin' | 'doctor';
  status: 'pending' | 'active' | 'suspended';
  hospitalId: string;
  hospitalName: string;
  hospitalKind: 'hospital' | 'individual';
  plan: PlanId;
  filesBy: 'number' | 'name'; // how the hospital's health files are known
  isDemo: boolean;
  photo: number; // when the picture was changed, or 0
}

export async function startSession(cookies: AstroCookies, userId: string, secure: boolean): Promise<void> {
  const token = randomToken();
  const expires = Date.now() + LIFETIME;
  await run('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)', await sha256(token), userId, expires);
  cookies.set(COOKIE, token, { httpOnly: true, secure, sameSite: 'lax', path: '/', expires: new Date(expires) });
}

export async function endSession(cookies: AstroCookies): Promise<void> {
  const token = cookies.get(COOKIE)?.value;
  if (token) await run('DELETE FROM sessions WHERE token_hash = ?', await sha256(token));
  cookies.delete(COOKIE, { path: '/' });
}

/** Signs the person out everywhere, after a password change or a suspension. */
export const endAllSessions = (userId: string) => sql('DELETE FROM sessions WHERE user_id = ?', userId);

export async function readSession(cookies: AstroCookies): Promise<SessionUser | null> {
  const token = cookies.get(COOKIE)?.value;
  if (!token) return null;
  const now = Date.now();
  const row = await one<Omit<SessionUser, 'isDemo'> & { isDemo: number }>(
    `SELECT u.id, u.name, u.role, u.status, u.photo, h.id AS hospitalId, h.name AS hospitalName,
            h.kind AS hospitalKind, h.plan, h.files_by AS filesBy, h.is_demo AS isDemo
     FROM sessions s JOIN users u ON u.id = s.user_id JOIN hospitals h ON h.id = u.hospital_id
     WHERE s.token_hash = ? AND s.expires_at > ? AND u.status != 'suspended' AND h.paused_at IS NULL AND (h.expires_at IS NULL OR h.expires_at > ?)`,
    await sha256(token), now, now,
  );
  return row && { ...row, isDemo: row.isDemo === 1 };
}
