import { env } from 'cloudflare:workers';
import { getCase } from '~/lib/cases';
import { sameText, signFile } from '~/lib/crypto';
import { one } from '~/lib/db';
import { NOT_FOUND, Problem, route } from '~/lib/http';

/** Sends a scan to its doctor's browser, or to the model server that holds a signed link. */
export const GET = route({ access: 'public' }, async ({ user, context }) => {
  const id = context.params.id!;
  const file = await one<{ case_id: string; r2_key: string }>('SELECT case_id, r2_key FROM files WHERE id = ?', id);
  if (!file) throw new Problem(404, NOT_FOUND, 'not_found');

  const { searchParams } = context.url;
  const until = Number(searchParams.get('until'));
  const signed = until > Date.now() && sameText(searchParams.get('signature') ?? '', await signFile(id, until));
  if (!signed) {
    if (!user || user.status !== 'active') throw new Problem(401, ['Please sign in again.', 'سجّل الدخول مرة أخرى.'], 'signed_out');
    await getCase(user, file.case_id, 'read');
  }
  const object = await env.FILES.get(file.r2_key);
  if (!object) throw new Problem(404, NOT_FOUND, 'not_found');
  return new Response(object.body as unknown as BodyInit, {
    headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(object.size), 'Cache-Control': 'private, max-age=3600' },
  });
});
