import { env } from 'cloudflare:workers';
import { Callback } from '~/lib/contract';
import { sameText, sha256 } from '~/lib/crypto';
import { one, run } from '~/lib/db';
import { NOT_FOUND, Problem, route } from '~/lib/http';

/** The model server sends its answer here, once, with the token it was given for this run. */
export const POST = route({ access: 'public' }, async ({ context }) => {
  const id = context.params.run!;
  const row = await one<{ callback_hash: string | null; status: string }>('SELECT callback_hash, status FROM runs WHERE id = ?', id);
  const token = context.url.searchParams.get('token') ?? '';
  if (!row?.callback_hash || row.status !== 'running' || !sameText(row.callback_hash, await sha256(token))) throw new Problem(404, NOT_FOUND, 'not_found');

  const answer = Callback.safeParse(await context.request.json().catch(() => null));
  const finish = (status: string, error: string | null, url: string | null) =>
    run(`UPDATE runs SET status = ?, error = ?, result_url = ?, finished_at = ?, callback_hash = NULL WHERE id = ? AND status = 'running'`, status, error, url, Date.now(), id);

  if (!answer.success) {
    await finish('failed', 'bad_answer', null);
    return Response.json({ error: 'The answer does not match the Voxa Model API.', issues: answer.error.issues.slice(0, 5) }, { status: 422 });
  }
  if (answer.data.status === 'failed') return void (await finish('failed', answer.data.error, null));
  const key = `results/${id}.json`;
  await env.FILES.put(key, JSON.stringify(answer.data.result));
  await finish('done', null, key);
});
