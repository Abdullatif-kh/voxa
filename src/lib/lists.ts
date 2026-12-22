/** Reads used by the list pages. */
import { all } from './db';
import type { Task } from './tasks';

export interface CaseLine {
  id: string;
  title: string;
  task: Task;
  created_at: number;
  doctor: string;
  code: string | null;
  verdict: string | null;
  signed_at: number | null;
}

const LINES = `SELECT c.id, c.title, c.task, c.created_at, u.name AS doctor, p.code, r.signed_at,
    (SELECT o.verdict FROM opinions o JOIN runs n ON n.id = o.run_id WHERE n.case_id = c.id ORDER BY o.updated_at DESC LIMIT 1) AS verdict
  FROM cases c JOIN users u ON u.id = c.doctor_id LEFT JOIN patients p ON p.id = c.patient_id LEFT JOIN reports r ON r.case_id = c.id`;

const like = (text: string) => `%${text.trim().slice(0, 60).replace(/[\\%_]/g, '\\$&')}%`;

export const casesOfDoctor = (doctorId: string, search: string) =>
  all<CaseLine>(`${LINES} WHERE c.doctor_id = ? AND (c.title LIKE ? ESCAPE '\\' OR IFNULL(p.code, '') LIKE ? ESCAPE '\\') ORDER BY c.created_at DESC LIMIT 200`, doctorId, like(search), like(search));

export const casesOfPatient = (hospitalId: string, patientId: string) =>
  all<CaseLine>(`${LINES} WHERE c.hospital_id = ? AND c.patient_id = ? ORDER BY c.created_at DESC`, hospitalId, patientId);

export const patientsOf = (hospitalId: string, search: string) =>
  all<{ id: string; code: string; scans: number; latest: number | null }>(
    `SELECT p.id, p.code, COUNT(c.id) AS scans, MAX(c.created_at) AS latest FROM patients p LEFT JOIN cases c ON c.patient_id = p.id
     WHERE p.hospital_id = ? AND p.code LIKE ? ESCAPE '\\' GROUP BY p.id ORDER BY IFNULL(MAX(c.created_at), p.created_at) DESC LIMIT 200`, hospitalId, like(search));
