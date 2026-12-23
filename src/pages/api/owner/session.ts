import { NOT_FOUND, Problem, route } from '~/lib/http';
import { canSkipGoogle, endOwner, LOCAL, startOwner } from '~/lib/owner';

/** Signs in without Google, only on a developer's own computer. */
export const POST = route({ access: 'public' }, async ({ context }) => {
  if (!canSkipGoogle(context.url.hostname)) throw new Problem(404, NOT_FOUND, 'not_found');
  await startOwner(context.cookies, LOCAL, false);
});

export const DELETE = route({ access: 'public' }, async ({ context }) => endOwner(context.cookies));
