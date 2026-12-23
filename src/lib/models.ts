import { env } from 'cloudflare:workers';
import { Health, type HealthInfo } from './contract';
import { all } from './db';
import { Problem } from './http';
import type { Offer } from './recommend';
import type { Task } from './tasks';

const PRIVATE = /^(localhost|.*\.(localhost|local|internal)|\d+\.\d+\.\d+\.\d+|\[.*\])$/i;

/** Accepts public https addresses only, so nobody can point Voxa at a private network. */
export function cleanAddress(input: string): string {
  const bad = new Problem(422, ['Use a full address that starts with https://', 'اكتب العنوان كاملًا ويبدأ بـ https://'], 'bad_address');
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw bad;
  }
  const local = env.ALLOW_LOCAL_MODELS === 'true' && ['localhost', '127.0.0.1'].includes(url.hostname);
  if (!local && (url.protocol !== 'https:' || PRIVATE.test(url.hostname))) throw bad;
  if (url.username || url.password) throw bad;
  return (url.origin + url.pathname).replace(/\/+$/, '').replace(/\/v1$/, '');
}

/** Asks the model server who it is. */
export async function askHealth(address: string, key: string, wait = 90_000): Promise<HealthInfo> {
  let response: Response;
  try {
    response = await fetch(`${address}/v1/health`, { headers: { Authorization: `Bearer ${key}` }, redirect: 'manual', signal: AbortSignal.timeout(wait) });
  } catch {
    throw new Problem(422, ['No answer from this address. Is the model server running?', 'لا يوجد رد من هذا العنوان. هل سيرفر النموذج يعمل؟'], 'no_answer');
  }
  if (response.status === 401) throw new Problem(422, ['The server answered, but the key is wrong.', 'السيرفر رد، لكن المفتاح غير صحيح.'], 'bad_key');
  const health = Health.safeParse(await response.json().catch(() => null));
  if (!response.ok || !health.success)
    throw new Problem(422, ['Something answered, but it does not speak the Voxa Model API.', 'وصل رد، لكنه لا يتبع واجهة نماذج فوكسا.'], 'bad_answer');
  return health.data;
}

/** What the model was made for, as it is stored. */
export const fitsOf = (health: HealthInfo) => JSON.stringify({ body: health.body ?? [], ...(health.max_slice_mm ? { max_slice_mm: health.max_slice_mm } : {}) });

/** The models of a hospital, with how often its doctors agreed with each. */
export async function offersOf(hospitalId: string): Promise<(Offer & { task: Task })[]> {
  const rows = await all<{ id: string; name: string; task: Task; required: string; variants: string; fits: string; answers: number; agree: number }>(
    `SELECT m.id, m.name, m.task, m.required, m.variants, m.fits,
            (SELECT COUNT(*) FROM runs r JOIN opinions o ON o.run_id = r.id WHERE r.model_id = m.id) AS answers,
            (SELECT COUNT(*) FROM runs r JOIN opinions o ON o.run_id = r.id WHERE r.model_id = m.id AND o.verdict = 'agree') AS agree
     FROM models m WHERE m.hospital_id = ? ORDER BY m.created_at DESC`, hospitalId);
  return rows.map((m) => ({ ...m, required: JSON.parse(m.required), variants: JSON.parse(m.variants), fits: JSON.parse(m.fits) }));
}
