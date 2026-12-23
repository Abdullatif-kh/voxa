import { env } from 'cloudflare:workers';
import type { SessionUser } from './auth';
import { newId, randomToken, sha256, decrypt, signFile } from './crypto';
import { all, logActivity, one, run, sql, batch } from './db';
import { NOT_FOUND, Problem } from './http';
import { PLANS } from './plans';
import { findingOf } from './summary';
import type { ModelResult } from './contract';
import { readerOf } from './open-models';
import type { Body } from './recommend';
import { RECORDED, TASKS, type Task } from './tasks';

const HALF_HOUR = 1_800_000;

export interface CaseRow {
  id: string;
  hospital_id: string;
  doctor_id: string;
  doctor_name: string;
  patient_id: string | null;
  patient_code: string | null;
  patient_name: string | null;
  title: string;
  task: Task;
  sample: string | null;
  body: Body | '';
  finding: string;
  slice_mm: number | null;
  marks: string;
  created_at: number;
  signed_at: number | null;
}

export interface RunRow {
  id: string;
  case_id: string;
  model_id: string | null;
  model_name: string;
  variant: string;
  variant_name: string;
  source: 'live' | 'recorded';
  address: string | null; // of the model, while the hospital still has it
  status: 'running' | 'done' | 'failed';
  error: string | null;
  created_at: number;
  finished_at: number | null;
  verdict: 'agree' | 'partly' | 'disagree' | null;
  note: string | null;
}

/** Colleagues in the hospital can read a case. Only its own doctor can change it, until it is signed. */
export async function getCase(user: SessionUser, id: string, access: 'read' | 'write'): Promise<CaseRow> {
  const row = await one<CaseRow>(
    `SELECT c.*, u.name AS doctor_name, p.code AS patient_code, p.name AS patient_name, r.signed_at
     FROM cases c JOIN users u ON u.id = c.doctor_id
     LEFT JOIN patients p ON p.id = c.patient_id LEFT JOIN reports r ON r.case_id = c.id
     WHERE c.id = ? AND c.hospital_id = ?`,
    id, user.hospitalId,
  );
  if (!row) throw new Problem(404, NOT_FOUND, 'not_found');
  if (access === 'write') {
    if (row.doctor_id !== user.id)
      throw new Problem(403, ['Only the doctor of this case can change it.', 'لا يعدّل الحالة إلا طبيبها.'], 'not_owner');
    if (row.signed_at)
      throw new Problem(409, ['This report is signed, so the case is locked.', 'التقرير موقّع، لذلك الحالة مقفلة.'], 'signed');
  }
  return row;
}

export const getRuns = (caseId: string) =>
  all<RunRow>(
    `SELECT r.id, r.case_id, r.model_id, r.model_name, r.variant, r.variant_name, r.source, m.base_url AS address, r.error, r.created_at, r.finished_at,
            CASE WHEN r.status = 'running' AND r.created_at < ? THEN 'failed' ELSE r.status END AS status, o.verdict, o.note
     FROM runs r LEFT JOIN opinions o ON o.run_id = r.id LEFT JOIN models m ON m.id = r.model_id WHERE r.case_id = ? ORDER BY r.created_at, r.rowid`,
    Date.now() - HALF_HOUR, caseId,
  );

export interface PatientFile { id: string; code: string; name: string }

/** The health file a doctor chose. Doctors choose, and only the hospital adds files or changes them. */
export async function patientFor(user: SessionUser, id: string): Promise<PatientFile> {
  const row = await one<PatientFile>('SELECT id, code, name FROM patients WHERE id = ? AND hospital_id = ?', id, user.hospitalId);
  if (!row) throw new Problem(404, ['This health file is not in your hospital.', 'هذا الملف الصحي غير موجود في مستشفاك.'], 'no_patient');
  return row;
}

const taken = (code: string) => new Problem(409, [`File number ${code} is already used.`, `رقم الملف ${code} مستخدم من قبل.`], 'code_taken');

/** Checks what the hospital typed. A hospital that works with numbers never stores a name. */
function readFile(user: SessionUser, given: { code?: string; name?: string }): { code: string; name: string } {
  const name = user.filesBy === 'name' ? (given.name ?? '') : '';
  if (user.filesBy === 'number' && !given.code) throw new Problem(422, ['Your hospital works with file numbers.', 'مستشفاك يعمل بأرقام الملفات.'], 'number_only');
  if (user.filesBy === 'name' && !name) throw new Problem(422, ['Write the name.', 'اكتب الاسم.'], 'no_name');
  // Two people can have the same name, so every file has a number of its own.
  return { name, code: given.code || `V-${crypto.getRandomValues(new Uint32Array(1))[0]!.toString(36).toUpperCase().padStart(7, '0')}` };
}

export async function newFile(user: SessionUser, given: { code?: string; name?: string }): Promise<PatientFile> {
  const { code, name } = readFile(user, given);
  const row = await one<PatientFile>(
    'INSERT INTO patients (id, hospital_id, code, name, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (hospital_id, code) DO NOTHING RETURNING id, code, name',
    newId('pat'), user.hospitalId, code, name, Date.now());
  if (!row) throw taken(code);
  return row;
}

export async function changeFile(user: SessionUser, id: string, given: { code?: string; name?: string }): Promise<PatientFile> {
  const old = await patientFor(user, id);
  const { code, name } = readFile(user, { ...given, code: given.code || old.code });
  if (await one('SELECT 1 FROM patients WHERE hospital_id = ? AND code = ? AND id != ?', user.hospitalId, code, id)) throw taken(code);
  await run('UPDATE patients SET code = ?, name = ? WHERE id = ?', code, name, id);
  return { id, code, name };
}

/** A demo is open to anyone, so it holds fewer scans. */
const DEMO_SCANS = 30;

export async function checkScanLimit(user: SessionUser): Promise<void> {
  const now = new Date();
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const used = await one<{ n: number }>('SELECT COUNT(*) AS n FROM cases WHERE hospital_id = ? AND created_at >= ?', user.hospitalId, start);
  if ((used?.n ?? 0) >= (user.isDemo ? DEMO_SCANS : PLANS[user.plan].scans))
    throw new Problem(402, ['Your plan has no scans left this month.', 'انتهت أشعات خطتك لهذا الشهر.'], 'plan_limit');
}

export const recordedRun = (caseId: string, task: Task, variantId: string, at = Date.now()) => {
  const recorded = RECORDED[task]!;
  const variant = recorded.variants.find((v) => v.id === variantId) ?? recorded.variants[0]!;
  const id = newId('run');
  const keep = sql('UPDATE cases SET finding = ? WHERE id = ?', JSON.stringify(variant.finding), caseId);
  const statement = sql(
    `INSERT INTO runs (id, case_id, model_name, variant, variant_name, source, status, result_url, created_at, finished_at)
     VALUES (?, ?, ?, ?, ?, 'recorded', 'done', ?, ?, ?)`,
    id, caseId, recorded.model, variant.id, variant.name[0], `/samples/${TASKS[task].sample}/${variant.id}.json`, at, at,
  );
  return { id, statements: [statement, keep] };
};

interface ModelRow { id: string; name: string; task: Task; base_url: string; key_encrypted: string; variants: string; required: string }

/** Sends the scan to the hospital's own model server. The answer comes back to /api/callback. */
export async function startLiveRun(user: SessionUser, item: CaseRow, modelId: string, variantId: string, origin: string): Promise<string> {
  const model = await one<ModelRow>('SELECT * FROM models WHERE id = ? AND hospital_id = ?', modelId, user.hospitalId);
  if (!model || model.task !== item.task) throw new Problem(404, NOT_FOUND, 'not_found');
  const variants = JSON.parse(model.variants) as { id: string; name: string }[];
  const variant = variants.find((v) => v.id === variantId) ?? variants[0]!;
  const files = await all<{ id: string; role: string; name: string }>('SELECT id, role, name FROM files WHERE case_id = ?', item.id);
  const missing = (JSON.parse(model.required) as string[]).filter((role) => !files.some((f) => f.role === role));
  if (!files.length || missing.length) {
    const names = missing.map((role) => TASKS[item.task].roles[role] ?? ([role, role] as const));
    throw new Problem(422, [`This model also needs: ${names.map((n) => n[0]).join(', ')}.`, `هذا النموذج يحتاج أيضًا: ${names.map((n) => n[1]).join('، ')}.`], 'missing_files');
  }

  const id = newId('run');
  const token = randomToken();
  await batch([
    sql(`INSERT INTO runs (id, case_id, model_id, model_name, variant, variant_name, source, status, callback_hash, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'live', 'running', ?, ?)`, id, item.id, model.id, model.name, variant.id, variant.name, await sha256(token), Date.now()),
    sql('UPDATE cases SET updated_at = ? WHERE id = ?', Date.now(), item.id),
    logActivity(user.hospitalId, user.name, 'run_started', item.title),
  ]);

  if (readerOf(model.base_url)) return id; // the doctor's own browser does the reading

  const expires = Date.now() + HALF_HOUR;
  const body = {
    id,
    task: item.task,
    variant: variant.id,
    files: await Promise.all(files.map(async (f) => ({ role: f.role, name: f.name, url: `${origin}/api/files/${f.id}?until=${expires}&signature=${await signFile(f.id, expires)}` }))),
    callback_url: `${origin}/api/callback/${id}?token=${token}`,
  };
  try {
    const response = await fetch(`${model.base_url}/v1/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await decrypt(model.key_encrypted)}` },
      body: JSON.stringify(body),
      redirect: 'manual',
      signal: AbortSignal.timeout(60_000),
    });
    if (response.status !== 202) throw new Error(`The model server answered ${response.status}.`);
  } catch (error) {
    console.error('model server', error);
    await run(`UPDATE runs SET status = 'failed', error = 'unreachable', finished_at = ? WHERE id = ? AND status = 'running'`, Date.now(), id);
  }
  return id;
}

/** Keeps a model's answer, and writes one line about it for the lists. */
export async function keepAnswer(runId: string, item: Pick<CaseRow, 'id' | 'task' | 'body'>, answer: { status: 'done'; result: ModelResult } | { status: 'failed'; error: string }): Promise<void> {
  const key = answer.status === 'done' ? `results/${runId}.json` : null;
  if (answer.status === 'done') await env.FILES.put(key!, JSON.stringify(answer.result));
  await batch([
    ...(answer.status === 'done' ? [sql(`UPDATE cases SET finding = ? WHERE id = ? AND EXISTS (SELECT 1 FROM runs WHERE id = ? AND status = 'running')`, JSON.stringify(findingOf(item.task, answer.result, item.body)), item.id, runId)] : []),
    sql(`UPDATE runs SET status = ?, error = ?, result_url = ?, finished_at = ?, callback_hash = NULL WHERE id = ? AND status = 'running'`, answer.status, answer.status === 'failed' ? answer.error : null, key, Date.now(), runId),
  ]);
}

/** Removes the stored files of these cases. Call it before the rows are deleted. */
export async function deleteCaseFiles(where: 'c.id' | 'c.hospital_id' | 'c.patient_id', value: string): Promise<void> {
  const rows = await all<{ key: string }>(
    `SELECT f.r2_key AS key FROM files f JOIN cases c ON c.id = f.case_id WHERE ${where} = ?1
     UNION SELECT r.result_url FROM runs r JOIN cases c ON c.id = r.case_id WHERE ${where} = ?1 AND r.source = 'live' AND r.result_url IS NOT NULL`,
    value,
  );
  for (let i = 0; i < rows.length; i += 1000) await env.FILES.delete(rows.slice(i, i + 1000).map((r) => r.key));
}
