import { startSession, endSession } from '~/lib/auth';
import { allow } from '~/lib/db';
import { createDemo } from '~/lib/demo';
import { Problem, route } from '~/lib/http';

export const POST = route({ access: 'public' }, async ({ user, context }) => {
  if (user?.isDemo) return { next: '/app' };
  if (!(await allow(`demo:${context.clientAddress}`, 30, 3_600_000)))
    throw new Problem(429, ['Too many demos from here. Try again in an hour.', 'محاولات كثيرة. حاول بعد ساعة.']);
  const id = await createDemo(context.locals.lang);
  if (user) await endSession(context.cookies);
  await startSession(context.cookies, id, context.url.protocol === 'https:');
  return { next: '/app' };
});
