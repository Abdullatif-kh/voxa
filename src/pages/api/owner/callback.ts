import type { APIRoute } from 'astro';
import { answerGoogle, hasGoogle, startOwner } from '~/lib/owner';

/** Google sends the owner back here. */
export const GET: APIRoute = async ({ cookies, url, redirect }) => {
  const email = hasGoogle() ? await answerGoogle(cookies, url) : null;
  if (!email) return redirect('/?problem=1');
  await startOwner(cookies, email, url.protocol === 'https:');
  return redirect('/');
};
