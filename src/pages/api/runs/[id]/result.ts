import { env } from 'cloudflare:workers';
import { getCase } from '~/lib/cases';
import { one } from '~/lib/db';
import { NOT_FOUND, Problem, route } from '~/lib/http';

export const GET = route({ access: 'doctor' }, async ({ user, context }) => {
  const row = await one<{ case_id: string; source: string; result_url: string | null }>('SELECT case_id, source, result_url FROM runs WHERE id = ?', context.params.id!);
  if (!row?.result_url) throw new Problem(404, NOT_FOUND, 'not_found');
  await getCase(user, row.case_id, 'read');
  if (row.source === 'recorded') return context.redirect(row.result_url);
  const file = await env.FILES.get(row.result_url);
  if (!file) throw new Problem(404, NOT_FOUND, 'not_found');
  return new Response(file.body as unknown as BodyInit, { headers: { 'Content-Type': 'application/json' } });
});
