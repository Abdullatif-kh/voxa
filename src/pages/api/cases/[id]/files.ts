import type { APIContext } from 'astro';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import type { SessionUser } from '~/lib/auth';
import { getCase } from '~/lib/cases';
import { newId } from '~/lib/crypto';
import { one, run } from '~/lib/db';
import { Problem, route } from '~/lib/http';
import { TASKS } from '~/lib/tasks';

const PART = 25 * 1024 * 1024; // a Worker has little memory, so larger scans arrive in parts
const MAX = 1024 * 1024 * 1024;
const DEMO_MAX = 200 * 1024 * 1024; // a demo is open to anyone
const limit = (user: SessionUser) => (user.isDemo ? DEMO_MAX : MAX);
const TYPES = {
  '.nii.gz': [0x1f, 0x8b],
  '.png': [0x89, 0x50, 0x4e, 0x47],
  '.jpg': [0xff, 0xd8, 0xff],
} as const;
type Extension = keyof typeof TYPES;

const typeOf = (data: ArrayBuffer): Extension => {
  const head = new Uint8Array(data, 0, Math.min(8, data.byteLength));
  const extension = (Object.keys(TYPES) as Extension[]).find((k) => TYPES[k].every((byte, i) => head[i] === byte));
  if (!extension) throw new Problem(415, ['Voxa cannot read this file type.', 'فوكسا ما يقرأ هذا النوع من الملفات.'], 'bad_type');
  return extension;
};

async function target(user: SessionUser, context: APIContext) {
  const item = await getCase(user, context.params.id!, 'write');
  const role = context.url.searchParams.get('role') ?? '';
  if (item.sample || !(role in TASKS[item.task].roles)) throw new Problem(422, ['This image does not belong here.', 'هذه الصورة ليست في مكانها.']);
  return { item, role, folder: `scans/${user.hospitalId}/${item.id}` };
}

async function save(caseId: string, role: string, id: string, extension: Extension, size: number, key: string) {
  const old = await one<{ r2_key: string }>('SELECT r2_key FROM files WHERE case_id = ? AND role = ?', caseId, role);
  // The original file name may hold a patient's name, so it is not kept.
  await run('INSERT INTO files (id, case_id, role, name, size, r2_key) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (case_id, role) DO UPDATE SET id = excluded.id, name = excluded.name, size = excluded.size, r2_key = excluded.r2_key',
    id, caseId, role, `${role}${extension}`, size, key);
  if (old && old.r2_key !== key) await env.FILES.delete(old.r2_key);
  return { id };
}

/** Stores one image, or one part of a large one. DICOM never arrives here: the browser rewrites it without patient details first. */
export const PUT = route({ access: 'doctor' }, async ({ user, context }) => {
  const { item, role, folder } = await target(user, context);
  const size = Number(context.request.headers.get('content-length'));
  if (!size || size > PART) throw new Problem(413, ['The file is too large.', 'الملف كبير جدا.'], 'too_large');
  const data = await context.request.arrayBuffer();
  const { searchParams } = context.url;
  const upload = searchParams.get('upload');
  if (upload) {
    const number = Number(searchParams.get('part'));
    if (!Number.isInteger(number) || number < 1 || number * PART > limit(user) + PART) throw new Problem(413, ['The file is too large.', 'الملف كبير جدا.'], 'too_large');
    if (number === 1) typeOf(data);
    const { etag, partNumber } = await env.FILES.resumeMultipartUpload(`${folder}/${role}-${fileId(searchParams)}.nii.gz`, upload).uploadPart(number, data);
    return { etag, partNumber };
  }
  const extension = typeOf(data);
  const id = newId('fil');
  const key = `${folder}/${id}${extension}`;
  await env.FILES.put(key, data);
  return save(item.id, role, id, extension, data.byteLength, key);
});

const fileId = (search: URLSearchParams) => {
  const id = search.get('file') ?? '';
  if (!/^fil_[\w-]{8,40}$/.test(id)) throw new Problem(422, ['This upload is not valid.', 'صار خطأ في الرفع. جرب مرة ثانية.']);
  return id;
};

const body = z.object({ parts: z.array(z.object({ etag: z.string().max(200), partNumber: z.int().min(1) })).max(60) });

/** Opens the upload of a large volume when `parts` is empty, and joins the parts at the end. */
export const POST = route({ access: 'doctor', body }, async ({ body, user, context }) => {
  const { item, role, folder } = await target(user, context);
  const { searchParams } = context.url;
  if (!body.parts.length) {
    const file = newId('fil');
    const { uploadId } = await env.FILES.createMultipartUpload(`${folder}/${role}-${file}.nii.gz`);
    return { file, upload: uploadId };
  }
  const id = fileId(searchParams);
  const key = `${folder}/${role}-${id}.nii.gz`;
  const object = await env.FILES.resumeMultipartUpload(key, searchParams.get('upload') ?? '').complete(body.parts);
  return save(item.id, role, id, '.nii.gz', object.size, key);
});
