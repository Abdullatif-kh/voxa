import type { D1PreparedStatement } from '@cloudflare/workers-types';
import { env } from 'cloudflare:workers';

type Value = string | number | null;

export const sql = (query: string, ...values: Value[]) => env.DB.prepare(query).bind(...values);
export const one = <T>(query: string, ...values: Value[]) => sql(query, ...values).first<T>();
export const all = async <T>(query: string, ...values: Value[]) => (await sql(query, ...values).all<T>()).results;
export const run = (query: string, ...values: Value[]) => sql(query, ...values).run();
export const batch = (statements: D1PreparedStatement[]) => env.DB.batch(statements);

export const logActivity = (hospitalId: string, userName: string, action: Action, target = '') =>
  sql('INSERT INTO activity (hospital_id, user_name, action, target, created_at) VALUES (?, ?, ?, ?, ?)', hospitalId, userName, action, target, Date.now());

export type Action =
  | 'patient_added' | 'patient_changed' | 'patient_linked' | 'patient_opened' | 'patient_deleted' | 'signed_in' | 'signed_up' | 'case_created' | 'case_deleted' | 'run_started' | 'opinion_saved' | 'report_signed' | 'report_changed'
  | 'member_invited' | 'member_joined' | 'member_changed' | 'invite_cancelled' | 'model_connected' | 'model_removed' | 'plan_changed' | 'files_by_changed' | 'paused' | 'opened';

/** Counts an attempt. Returns false when the key has used up its attempts for the window. */
export async function allow(key: string, max: number, windowMs: number): Promise<boolean> {
  const now = Date.now();
  const row = await one<{ count: number }>(
    `INSERT INTO limits (key, count, resets_at) VALUES (?1, 1, ?2)
     ON CONFLICT (key) DO UPDATE SET
       count = CASE WHEN resets_at < ?3 THEN 1 ELSE count + 1 END,
       resets_at = CASE WHEN resets_at < ?3 THEN ?2 ELSE resets_at END
     RETURNING count`,
    key, now + windowMs, now,
  );
  return (row?.count ?? 1) <= max;
}
