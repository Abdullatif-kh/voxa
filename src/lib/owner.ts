/** The site owner's sign-in. It uses Google, lives on its own domain, and shares nothing with the hospital accounts. */
import type { AstroCookies } from 'astro';
import { env } from 'cloudflare:workers';
import { one, run } from './db';
import { randomToken, sha256 } from './crypto';

const COOKIE = 'voxa_owner';
const WAITING = 'voxa_owner_google';
const LIFETIME = 1000 * 60 * 60 * 12;

export const isOwnerDomain = (hostname: string) => Boolean(env.OWNER_DOMAIN) && hostname === env.OWNER_DOMAIN;
const owners = () => (env.OWNER_EMAIL ?? '').toLowerCase().split(',').map((email) => email.trim()).filter(Boolean);
export const hasGoogle = () => Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && owners().length);
/** Local work has no Google, so one button signs in. SHOW_CODES is always off on Cloudflare. */
export const canSkipGoogle = (hostname: string) => env.SHOW_CODES === 'true' && !hasGoogle() && hostname.endsWith('.localhost');

export async function startOwner(cookies: AstroCookies, email: string, secure: boolean): Promise<void> {
  const token = randomToken();
  const expires = Date.now() + LIFETIME;
  await run('DELETE FROM owner_sessions WHERE expires_at < ?', Date.now());
  await run('INSERT INTO owner_sessions (token_hash, email, expires_at) VALUES (?, ?, ?)', await sha256(token), email, expires);
  cookies.set(COOKIE, token, { httpOnly: true, secure, sameSite: 'lax', path: '/', expires: new Date(expires) });
}

/** The owner's email, or null. An email taken off the list is refused at once. */
export async function readOwner(cookies: AstroCookies): Promise<string | null> {
  const token = cookies.get(COOKIE)?.value;
  if (!token) return null;
  const row = await one<{ email: string }>('SELECT email FROM owner_sessions WHERE token_hash = ? AND expires_at > ?', await sha256(token), Date.now());
  return row && (owners().includes(row.email) || (env.SHOW_CODES === 'true' && row.email === LOCAL)) ? row.email : null;
}
export const LOCAL = 'owner@localhost';

export async function endOwner(cookies: AstroCookies): Promise<void> {
  const token = cookies.get(COOKIE)?.value;
  if (token) await run('DELETE FROM owner_sessions WHERE token_hash = ?', await sha256(token));
  cookies.delete(COOKIE, { path: '/' });
}

const back = (origin: string) => `${origin}/api/owner/callback`;

/** The Google address to send the owner to. The three secrets wait in a cookie until Google answers. */
export async function askGoogle(cookies: AstroCookies, url: URL): Promise<string> {
  const [state, nonce, verifier] = [randomToken(), randomToken(), randomToken()];
  cookies.set(WAITING, `${state}.${nonce}.${verifier}`, { httpOnly: true, secure: url.protocol === 'https:', sameSite: 'lax', path: '/api/owner', maxAge: 600 });
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const challenge = btoa(String.fromCharCode(...digest)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
  return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID!, redirect_uri: back(url.origin), response_type: 'code', scope: 'openid email',
    state, nonce, code_challenge: challenge, code_challenge_method: 'S256', prompt: 'select_account',
  })}`;
}

interface Claims { iss: string; aud: string; exp: number; nonce?: string; email?: string; email_verified?: boolean }

/** What must be true of Google's answer before anyone is let in. */
export function acceptClaims(claims: Claims, want: { client: string; nonce: string; owners: string[]; now: number }): string | null {
  const email = claims.email?.toLowerCase() ?? '';
  const good = ['https://accounts.google.com', 'accounts.google.com'].includes(claims.iss) && claims.aud === want.client && claims.exp * 1000 > want.now
    && claims.nonce === want.nonce && claims.email_verified === true && want.owners.includes(email);
  return good ? email : null;
}

/** Finishes the sign-in. The token comes straight from Google over https, so its content can be trusted. */
export async function answerGoogle(cookies: AstroCookies, url: URL): Promise<string | null> {
  const [state, nonce, verifier] = (cookies.get(WAITING)?.value ?? '').split('.');
  cookies.delete(WAITING, { path: '/api/owner' });
  const code = url.searchParams.get('code');
  if (!state || !nonce || !verifier || !code || url.searchParams.get('state') !== state) return null;
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', signal: AbortSignal.timeout(20_000),
    body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID!, client_secret: env.GOOGLE_CLIENT_SECRET!, redirect_uri: back(url.origin), grant_type: 'authorization_code', code_verifier: verifier }),
  }).catch(() => null);
  if (!response?.ok) return null;
  const { id_token: token } = (await response.json()) as { id_token?: string };
  try {
    const part = token!.split('.')[1]!.replaceAll('-', '+').replaceAll('_', '/');
    const claims = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(part), (c) => c.charCodeAt(0)))) as Claims;
    return acceptClaims(claims, { client: env.GOOGLE_CLIENT_ID!, nonce, owners: owners(), now: Date.now() });
  } catch {
    return null;
  }
}
