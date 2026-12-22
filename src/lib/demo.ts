/** Builds a private hospital for one visitor, filled with open scans. It disappears after a day. */
import { hashPassword, newId, randomToken } from './crypto';
import { all, batch, logActivity, sql } from './db';
import { deleteCaseFiles, recordedRun } from './cases';
import { Problem } from './http';
import type { SessionUser } from './auth';
import type { Lang } from './i18n';
import { TASKS, type Task } from './tasks';

const DAY = 86_400_000;

export function notInDemo(user: SessionUser): void {
  if (user.isDemo) throw new Problem(403, ['Create a free account to do this. The demo uses open scans only.', 'أنشئ حسابًا مجانيًا لهذه الخطوة. التجربة تستخدم أشعة مفتوحة فقط.'], 'demo');
}

export async function createDemo(lang: Lang): Promise<string> {
  const pick = (en: string, ar: string) => (lang === 'ar' ? ar : en);
  const now = Date.now();

  const expired = await all<{ id: string }>('SELECT id FROM hospitals WHERE expires_at < ? LIMIT 20', now);
  for (const { id } of expired) {
    await deleteCaseFiles('c.hospital_id', id);
    await batch([sql('DELETE FROM hospitals WHERE id = ?', id)]);
  }

  const hospital = newId('hos');
  const nobody = await hashPassword(randomToken()); // no one can sign in to these accounts with a password
  const person = (name: string, role: 'admin' | 'doctor', daysAgo: number) => {
    const id = newId('usr');
    return { id, name, statement: sql(
      `INSERT INTO users (id, hospital_id, name, email, password_hash, role, status, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
      id, hospital, name, `${id}@demo.invalid`, nobody, role, now - 30 * DAY, now - daysAgo * DAY) };
  };
  const you = person(pick('Demo doctor', 'طبيب التجربة'), 'admin', 0);
  const second = person(pick('Dr. Sara', 'د. سارة'), 'doctor', 1);
  const third = person(pick('Dr. Omar', 'د. عمر'), 'doctor', 3);

  const patients = ['P-1042', 'P-1077', 'P-1090'].map((code) => ({ id: newId('pat'), code }));
  const statements = [
    sql(`INSERT INTO hospitals (id, name, kind, plan, is_demo, created_at, expires_at) VALUES (?, ?, 'hospital', 'clinic', 1, ?, ?)`, hospital, pick('Demo hospital', 'مستشفى التجربة'), now, now + DAY),
    you.statement, second.statement, third.statement,
    ...patients.map((p) => sql('INSERT INTO patients (id, hospital_id, code, created_at) VALUES (?, ?, ?, ?)', p.id, hospital, p.code, now - 20 * DAY)),
  ];

  const add = (task: Task, doctor: typeof you, patient: number, at: number, runs: string[], verdict?: 'agree' | 'partly' | 'disagree', note = '') => {
    const id = newId('cas');
    const title = pick(...(TASKS[task].name as unknown as [string, string]));
    statements.push(
      sql('INSERT INTO cases (id, hospital_id, doctor_id, patient_id, title, task, sample, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', id, hospital, doctor.id, patients[patient]!.id, title, task, TASKS[task].sample!, at, at),
    );
    runs.forEach((variant, i) => {
      const { id: runId, statement } = recordedRun(id, task, variant, at + i * 60_000);
      statements.push(statement);
      if (verdict && i === runs.length - 1)
        statements.push(sql('INSERT INTO opinions (run_id, doctor_id, verdict, note, updated_at) VALUES (?, ?, ?, ?, ?)', runId, doctor.id, verdict, note, at + 300_000));
    });
    statements.push(sql(`INSERT INTO activity (hospital_id, user_name, action, target, created_at) VALUES (?, ?, 'case_created', ?, ?)`, hospital, doctor.name, title, at));
  };
  add('lumbar_mri', third, 2, now - 6 * DAY, ['reference'], 'agree');
  add('mammogram', second, 1, now - 4 * DAY, ['single', 'ensemble'], 'partly', pick('The mass is clear in both views. I would grade it higher.', 'الكتلة واضحة في الصورتين. أرى أن درجتها أعلى.'));
  add('lumbar_mri', you, 2, now - 2 * DAY, ['reference']);
  add('mammogram', you, 1, now - DAY, ['ensemble']);
  add('ct', you, 2, now - 5 * 3_600_000, ['reference']);
  add('brain_mri', you, 0, now - 3_600_000, ['fast']);
  statements.push(logActivity(hospital, you.name, 'signed_in'));
  await batch(statements);
  return you.id;
}
