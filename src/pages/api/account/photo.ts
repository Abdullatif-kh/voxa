import { env } from 'cloudflare:workers';
import { run } from '~/lib/db';
import { Problem, route } from '~/lib/http';
import { photoKey, photoUrl, pictureType } from '~/lib/photos';

const MAX = 400 * 1024; // the browser makes the picture small before it sends it

export const PUT = route({ access: 'doctor' }, async ({ user, context }) => {
  const size = Number(context.request.headers.get('content-length'));
  const large = () => new Problem(413, ['The picture is too large.', 'الصورة كبيرة.'], 'too_large');
  if (!size || size > 12 * MAX) throw large();
  const data = await context.request.arrayBuffer();
  if (data.byteLength > MAX) throw large();
  const type = pictureType(data);
  if (!type) throw new Problem(415, ['Use a PNG, JPEG or WebP picture.', 'استخدم صورة PNG أو JPEG أو WebP.'], 'bad_type');
  const now = Date.now();
  await env.FILES.put(photoKey(user.hospitalId, user.id), data, { httpMetadata: { contentType: type } });
  await run('UPDATE users SET photo = ? WHERE id = ?', now, user.id);
  return { url: photoUrl(user.id, now) };
});

export const DELETE = route({ access: 'doctor' }, async ({ user }) => {
  await run('UPDATE users SET photo = 0 WHERE id = ?', user.id);
  await env.FILES.delete(photoKey(user.hospitalId, user.id));
});
