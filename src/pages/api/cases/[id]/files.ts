import { env } from 'cloudflare:workers';
import { getCase } from '~/lib/cases';
import { newId } from '~/lib/crypto';
import { run } from '~/lib/db';
import { notInDemo } from '~/lib/demo';
import { Problem, route } from '~/lib/http';
import { TASKS } from '~/lib/tasks';

const MAX = 95 * 1024 * 1024; // Cloudflare accepts request bodies up to 100 MB
const TYPES = {
  '.nii.gz': [0x1f, 0x8b],
  '.png': [0x89, 0x50, 0x4e, 0x47],
  '.jpg': [0xff, 0xd8, 0xff],
} as const;

/** Stores one image. DICOM never arrives here: the browser rewrites it without patient details first. */
export const PUT = route({ access: 'doctor' }, async ({ user, context }) => {
  notInDemo(user);
  const item = await getCase(user, context.params.id!, 'write');
  const role = context.url.searchParams.get('role') ?? '';
  if (item.sample || !(role in TASKS[item.task].roles)) throw new Problem(422, ['This image does not belong here.', 'هذه الصورة ليست في مكانها.']);

  const size = Number(context.request.headers.get('content-length'));
  if (!size || size > MAX) throw new Problem(413, ['The file is too large. The limit is 95 MB.', 'الملف كبير. الحد 95 ميجابايت.'], 'too_large');
  const data = await context.request.arrayBuffer();
  const head = new Uint8Array(data, 0, Math.min(8, data.byteLength));
  const extension = (Object.keys(TYPES) as (keyof typeof TYPES)[]).find((k) => TYPES[k].every((byte, i) => head[i] === byte));
  if (!extension || data.byteLength > MAX) throw new Problem(415, ['Voxa cannot read this file type.', 'لا يستطيع فوكسا قراءة هذا النوع من الملفات.'], 'bad_type');

  const id = newId('fil');
  const key = `scans/${user.hospitalId}/${item.id}/${id}${extension}`;
  await env.FILES.put(key, data);
  // The original file name may hold a patient's name, so it is not kept.
  await run('INSERT INTO files (id, case_id, role, name, size, r2_key) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (case_id, role) DO UPDATE SET id = excluded.id, name = excluded.name, size = excluded.size, r2_key = excluded.r2_key',
    id, item.id, role, `${role}${extension}`, data.byteLength, key);
  return { id };
});
