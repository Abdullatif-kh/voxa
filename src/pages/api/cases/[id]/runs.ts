import { z } from 'zod';
import { getCase, recordedRun, startLiveRun } from '~/lib/cases';
import { batch, logActivity, sql } from '~/lib/db';
import { Problem, route } from '~/lib/http';

const body = z.object({ model: z.string().max(60), variant: z.string().max(80) });

/** Asks a model for its opinion. "recorded" replays a saved result, and only for the open samples. */
export const POST = route({ access: 'doctor', body }, async ({ body, user, context }) => {
  const item = await getCase(user, context.params.id!, 'write');
  if (body.model !== 'recorded') return { id: await startLiveRun(user, item, body.model, body.variant, context.url.origin) };
  if (!item.sample) throw new Problem(422, ['Connect a model to read your own scans.', 'اربط نموذجًا لقراءة أشعتك.'], 'no_model');
  const { id, statements } = recordedRun(item.id, item.task, body.variant);
  await batch([...statements, sql('UPDATE cases SET updated_at = ? WHERE id = ?', Date.now(), item.id), logActivity(user.hospitalId, user.name, 'run_started', item.title)]);
  return { id };
});
