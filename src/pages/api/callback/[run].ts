import { keepAnswer, type CaseRow } from '~/lib/cases';
import { Callback } from '~/lib/contract';
import { sameText, sha256 } from '~/lib/crypto';
import { one } from '~/lib/db';
import { NOT_FOUND, Problem, route } from '~/lib/http';

/** The model server sends its answer here, once, with the token it was given for this run. */
export const POST = route({ access: 'public' }, async ({ context }) => {
  const id = context.params.run!;
  const row = await one<Pick<CaseRow, 'id' | 'task' | 'body'> & { callback_hash: string | null; status: string }>(
    'SELECT r.callback_hash, r.status, c.id, c.task, c.body FROM runs r JOIN cases c ON c.id = r.case_id WHERE r.id = ?', id);
  const token = context.url.searchParams.get('token') ?? '';
  if (!row?.callback_hash || row.status !== 'running' || !sameText(row.callback_hash, await sha256(token))) throw new Problem(404, NOT_FOUND, 'not_found');

  const answer = Callback.safeParse(await context.request.json().catch(() => null));
  if (!answer.success) {
    await keepAnswer(id, row, { status: 'failed', error: 'bad_answer' });
    return Response.json({ error: 'The answer does not match the Voxa Model API.', issues: answer.error.issues.slice(0, 5) }, { status: 422 });
  }
  await keepAnswer(id, row, answer.data);
});
