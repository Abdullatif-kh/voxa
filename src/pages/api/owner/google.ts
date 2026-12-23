import type { APIRoute } from 'astro';
import { z } from 'zod';
import { allow } from '~/lib/db';
import { Problem, route } from '~/lib/http';
import { answerGoogle, askGoogle, hasGoogle, startOwner } from '~/lib/owner';

/** Sends the owner to Google. */
export const GET: APIRoute = async ({ cookies, url, redirect, clientAddress, locals }) => {
  if (!hasGoogle() || !(await allow(`owner:${clientAddress}`, 20, 900_000))) return redirect('/?problem=1');
  return redirect(askGoogle(cookies, url, locals.lang));
};

/** The owner's page hands over Google's answer. */
export const POST = route({ access: 'public', body: z.object({ token: z.string().max(8000), state: z.string().max(200) }) }, async ({ body, context }) => {
  const email = hasGoogle() ? await answerGoogle(context.cookies, body) : null;
  if (!email) throw new Problem(403, ['This Google account cannot open this page.', 'حساب Google هذا ما يقدر يفتح الصفحة.'], 'not_owner');
  await startOwner(context.cookies, email, context.url.protocol === 'https:');
});
