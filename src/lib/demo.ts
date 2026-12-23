/** Builds a private hospital for one visitor, filled with open scans. It disappears after a day. */
import { env } from 'cloudflare:workers';
import { encrypt, hashPassword, newId, randomToken } from './crypto';
import { all, batch, logActivity, sql } from './db';
import { deleteCaseFiles, recordedRun } from './cases';
import { Problem } from './http';
import type { SessionUser } from './auth';
import type { Lang } from './i18n';
import { allReaders, askHealth, fitsOf } from './models';
import { OPEN_MODELS } from './open-models';
import { photoKey } from './photos';
import { TASKS, type Task } from './tasks';

const DAY = 86_400_000;

export function notInDemo(user: SessionUser): void {
  if (user.isDemo) throw new Problem(403, ['Create a free account to do this. It is not part of the demo.', 'هذه الخطوة ليست ضمن التجربة. أنشئ حساب مجاني لها.'], 'demo');
}

/** The models with a server that the demo can use. One that is not running is left out, so the demo always opens. */
async function demoModels(hospital: string, now: number) {
  const key = env.DEMO_MODEL_KEY ?? '';
  const addresses = env.DEMO_MODELS.split(',').map((a) => a.trim()).filter(Boolean);
  if (!key || !addresses.length) return [];
  const sealed = await encrypt(key);
  const found = await Promise.all(addresses.map((address) => askHealth(address, key, 4_000).then((health) => ({ address, health })).catch(() => null)));
  const inBrowser = Object.values(OPEN_MODELS).map((m) => m.task);
  return found.filter((f) => f !== null && !inBrowser.includes(f.health.task)).map((f) => f!).map(({ address, health: h }) => sql(
    `INSERT INTO models (id, hospital_id, name, version, task, base_url, key_encrypted, roles, required, variants, fits, checked_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    newId('mod'), hospital, h.name, h.version, h.task, address, sealed, JSON.stringify(h.roles), JSON.stringify(h.required), JSON.stringify(h.variants), fitsOf(h), now, now));
}

export async function createDemo(lang: Lang): Promise<string> {
  const pick = (en: string, ar: string) => (lang === 'ar' ? ar : en);
  const now = Date.now();

  const expired = await all<{ id: string }>('SELECT id FROM hospitals WHERE expires_at < ? LIMIT 20', now);
  for (const { id } of expired) {
    await deleteCaseFiles('c.hospital_id', id);
    const faces = await all<{ id: string }>('SELECT id FROM users WHERE hospital_id = ? AND photo > 0', id);
    if (faces.length) await env.FILES.delete(faces.map((u) => photoKey(id, u.id)));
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
  const you = person(pick('Dr. Mohammed', 'د. محمد'), 'admin', 0);
  const second = person(pick('Dr. Sara', 'د. سارة'), 'doctor', 1);
  const third = person(pick('Dr. Omar', 'د. عمر'), 'doctor', 3);

  // Invented names. The open scans have no names.
  const patients = [
    ['P-1042', pick('Khalid Hassan', 'خالد حسن')],
    ['P-1077', pick('Noura Mohammed', 'نورة محمد')],
    ['P-1090', pick('Sara Ali', 'سارة علي')],
    ['P-1103', pick('Fahad Saleh', 'فهد صالح')],
  ].map(([code, name]) => ({ id: newId('pat'), code, name }));
  const statements = [
    sql(`INSERT INTO hospitals (id, name, kind, plan, files_by, is_demo, created_at, expires_at) VALUES (?, ?, 'hospital', 'clinic', 'name', 1, ?, ?)`, hospital, pick('Saudi Oncology Hospital', 'مستشفى الأورام السعودي'), now, now + DAY),
    you.statement, second.statement, third.statement,
    ...patients.map((p) => sql('INSERT INTO patients (id, hospital_id, code, name, created_at) VALUES (?, ?, ?, ?, ?)', p.id, hospital, p.code, p.name, now - 20 * DAY)),
  ];

  const add = (task: Task, doctor: typeof you, patient: number, at: number, runs: string[], verdict?: 'agree' | 'partly' | 'disagree', note = '') => {
    const id = newId('cas');
    const title = pick(...(TASKS[task].name as unknown as [string, string]));
    statements.push(
      sql('INSERT INTO cases (id, hospital_id, doctor_id, patient_id, title, task, sample, body, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', id, hospital, doctor.id, patients[patient]!.id, title, task, TASKS[task].sample!, task === 'ct' ? 'chest' : '', at, at),
    );
    runs.forEach((variant, i) => {
      const { id: runId, statements: kept } = recordedRun(id, task, variant, at + i * 60_000);
      statements.push(...kept);
      if (verdict && i === runs.length - 1)
        statements.push(sql('INSERT INTO opinions (run_id, doctor_id, verdict, note, updated_at) VALUES (?, ?, ?, ?, ?)', runId, doctor.id, verdict, note, at + 300_000));
    });
    statements.push(sql(`INSERT INTO activity (hospital_id, user_name, action, target, created_at) VALUES (?, ?, 'case_created', ?, ?)`, hospital, doctor.name, title, at));
  };
  add('brain_mri', second, 0, now - 7 * DAY, ['careful'], 'agree');
  add('lumbar_mri', third, 2, now - 6 * DAY, ['reference'], 'agree');
  add('mammogram', second, 1, now - 4 * DAY, ['single', 'ensemble'], 'partly', pick('The mass is clear in both views. I would grade it higher.', 'الكتلة واضحة في الصورتين. أرى أن درجتها أعلى.'));
  add('lumbar_mri', you, 2, now - 2 * DAY, ['reference']);
  add('mammogram', you, 1, now - DAY, ['ensemble']);
  add('ct', you, 2, now - 5 * 3_600_000, ['reference']);
  add('brain_mri', you, 0, now - 3_600_000, ['fast']);
  statements.push(...allReaders(hospital, now), ...(await demoModels(hospital, now)), logActivity(hospital, you.name, 'signed_in'));
  await batch(statements);
  return you.id;
}
