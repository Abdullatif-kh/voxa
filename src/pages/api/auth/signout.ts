import { endSession } from '~/lib/auth';
import { route } from '~/lib/http';

export const POST = route({ access: 'public' }, async ({ context }) => {
  await endSession(context.cookies);
  return { next: '/' };
});
