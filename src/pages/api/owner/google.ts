import type { APIRoute } from 'astro';
import { allow } from '~/lib/db';
import { askGoogle, hasGoogle } from '~/lib/owner';

export const GET: APIRoute = async ({ cookies, url, redirect, clientAddress }) => {
  if (!hasGoogle() || !(await allow(`owner:${clientAddress}`, 20, 900_000))) return redirect('/?problem=1');
  return redirect(await askGoogle(cookies, url));
};
