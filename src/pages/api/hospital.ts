import { z } from 'zod';
import { batch, logActivity, sql } from '~/lib/db';
import { route } from '~/lib/http';

/** Chooses how health files are known. Going back to numbers deletes every stored name. */
export const PUT = route({ access: 'admin', body: z.object({ filesBy: z.enum(['number', 'name']) }) }, async ({ body, user }) => {
  await batch([
    sql('UPDATE hospitals SET files_by = ? WHERE id = ?', body.filesBy, user.hospitalId),
    ...(body.filesBy === 'number' ? [sql(`UPDATE patients SET name = '' WHERE hospital_id = ?`, user.hospitalId)] : []),
    logActivity(user.hospitalId, user.name, 'files_by_changed', body.filesBy),
  ]);
});
