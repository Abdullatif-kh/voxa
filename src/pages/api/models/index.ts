import { z } from 'zod';
import { encrypt, newId } from '~/lib/crypto';
import { batch, logActivity, sql } from '~/lib/db';
import { notInDemo } from '~/lib/demo';
import { route } from '~/lib/http';
import { addReader, askHealth, cleanAddress, fitsOf } from '~/lib/models';
import { OPEN_MODELS, READERS } from '~/lib/open-models';

const body = z.union([z.object({ reader: z.enum(READERS) }), z.object({ address: z.string().min(8).max(300), key: z.string().trim().min(16).max(300) })]);

/** Connects a model. One with a server is saved only after the server answers correctly. */
export const POST = route({ access: 'admin', body }, async ({ body, user }) => {
  if ('reader' in body) {
    const { name } = OPEN_MODELS[body.reader];
    await batch([addReader(user.hospitalId, body.reader), logActivity(user.hospitalId, user.name, 'model_connected', name)]);
    return { name };
  }
  notInDemo(user);
  const address = cleanAddress(body.address);
  const health = await askHealth(address, body.key);
  const now = Date.now();
  await batch([
    sql(`INSERT INTO models (id, hospital_id, name, version, task, base_url, key_encrypted, roles, required, variants, fits, checked_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      newId('mod'), user.hospitalId, health.name, health.version, health.task, address, await encrypt(body.key), JSON.stringify(health.roles), JSON.stringify(health.required), JSON.stringify(health.variants), fitsOf(health), now, now),
    logActivity(user.hospitalId, user.name, 'model_connected', health.name),
  ]);
  return { name: health.name };
});
