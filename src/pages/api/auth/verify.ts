import { z } from 'zod';
import { useCode } from '~/lib/codes';
import { run } from '~/lib/db';
import * as fields from '~/lib/fields';
import { route } from '~/lib/http';

export const POST = route({ access: 'signed-in', body: z.object({ code: fields.code }) }, async ({ body, user }) => {
  if (user.status === 'pending') {
    await useCode(user.id, 'verify', body.code);
    await run(`UPDATE users SET status = 'active' WHERE id = ? AND status = 'pending'`, user.id);
  }
  return { next: '/app' };
});
