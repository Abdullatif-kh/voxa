import { getCase, getRuns } from '~/lib/cases';
import { one } from '~/lib/db';
import { NOT_FOUND, Problem, route } from '~/lib/http';

/** The page asks for this while a model is working. */
export const GET = route({ access: 'doctor' }, async ({ user, context }) => {
  const row = await one<{ case_id: string }>('SELECT case_id FROM runs WHERE id = ?', context.params.id!);
  if (!row) throw new Problem(404, NOT_FOUND, 'not_found');
  await getCase(user, row.case_id, 'read');
  const found = (await getRuns(row.case_id)).find((r) => r.id === context.params.id);
  return { status: found!.status, error: found!.error };
});
