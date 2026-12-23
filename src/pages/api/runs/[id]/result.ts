import { env } from 'cloudflare:workers';
import { getCase, keepAnswer } from '~/lib/cases';
import { Callback } from '~/lib/contract';
import { one } from '~/lib/db';
import { NOT_FOUND, Problem, route } from '~/lib/http';
import { readerOf } from '~/lib/open-models';

export const GET = route({ access: 'doctor' }, async ({ user, context }) => {
  const row = await one<{ case_id: string; source: string; result_url: string | null }>('SELECT case_id, source, result_url FROM runs WHERE id = ?', context.params.id!);
  if (!row?.result_url) throw new Problem(404, NOT_FOUND, 'not_found');
  await getCase(user, row.case_id, 'read');
  if (row.source === 'recorded') return context.redirect(row.result_url);
  const file = await env.FILES.get(row.result_url);
  if (!file) throw new Problem(404, NOT_FOUND, 'not_found');
  return new Response(file.body as unknown as BodyInit, { headers: { 'Content-Type': 'application/json' } });
});

/** The answer of a model that ran in the doctor's own browser. No other model may answer here. */
export const PUT = route({ access: 'doctor', body: Callback }, async ({ body, user, context }) => {
  const row = await one<{ id: string; case_id: string; status: string; base_url: string | null }>(
    'SELECT r.id, r.case_id, r.status, m.base_url FROM runs r LEFT JOIN models m ON m.id = r.model_id WHERE r.id = ?', context.params.id!);
  if (!row || !readerOf(row.base_url)) throw new Problem(404, NOT_FOUND, 'not_found');
  const item = await getCase(user, row.case_id, 'write');
  if (row.status === 'running') await keepAnswer(row.id, item, body);
});
