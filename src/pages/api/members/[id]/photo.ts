import { env } from 'cloudflare:workers';
import { one } from '~/lib/db';
import { NOT_FOUND, Problem, route } from '~/lib/http';
import { photoKey } from '~/lib/photos';

/** Shown to colleagues in the same hospital, and to nobody else. */
export const GET = route({ access: 'doctor' }, async ({ user, context }) => {
  const member = await one<{ id: string }>('SELECT id FROM users WHERE id = ? AND hospital_id = ? AND photo > 0', context.params.id!, user.hospitalId);
  const object = member && (await env.FILES.get(photoKey(user.hospitalId, member.id)));
  if (!object) throw new Problem(404, NOT_FOUND, 'not_found');
  return new Response(object.body as unknown as BodyInit, {
    headers: { 'Content-Type': object.httpMetadata?.contentType ?? 'image/jpeg', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=86400' },
  });
});
