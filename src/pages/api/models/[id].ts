import { decrypt } from '~/lib/crypto';
import { batch, logActivity, one, run, sql } from '~/lib/db';
import { NOT_FOUND, Problem, route } from '~/lib/http';
import { askHealth, fitsOf } from '~/lib/models';
import { OPEN_MODELS, readerOf } from '~/lib/open-models';

const find = async (id: string, hospitalId: string) => {
  const row = await one<{ id: string; name: string; base_url: string; key_encrypted: string }>('SELECT id, name, base_url, key_encrypted FROM models WHERE id = ? AND hospital_id = ?', id, hospitalId);
  if (!row) throw new Problem(404, NOT_FOUND, 'not_found');
  return row;
};

/** Tests the connection again, and picks up a new version of the model. */
export const POST = route({ access: 'admin' }, async ({ user, context }) => {
  const model = await find(context.params.id!, user.hospitalId);
  const reader = readerOf(model.base_url);
  const health = reader ? OPEN_MODELS[reader] : await askHealth(model.base_url, await decrypt(model.key_encrypted));
  await run('UPDATE models SET name = ?, version = ?, task = ?, roles = ?, required = ?, variants = ?, fits = ?, checked_at = ? WHERE id = ?',
    health.name, health.version, health.task, JSON.stringify(health.roles), JSON.stringify(health.required), JSON.stringify(health.variants), fitsOf(health), Date.now(), model.id);
});

export const DELETE = route({ access: 'admin' }, async ({ user, context }) => {
  const model = await find(context.params.id!, user.hospitalId);
  await batch([sql('DELETE FROM models WHERE id = ?', model.id), logActivity(user.hospitalId, user.name, 'model_removed', model.name)]);
});
