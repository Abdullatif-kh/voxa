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
export const hasGoogle = () => Boolean(env.GOOGLE_CLIENT_ID && owners().length);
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

/** The Google address to send the owner to. Google answers with a signed token, so Voxa keeps no Google secret. */
export function askGoogle(cookies: AstroCookies, url: URL, lang: string): string {
  const [state, nonce] = [`${randomToken()}.${lang}`, randomToken()];
  cookies.set(WAITING, JSON.stringify({ state, nonce }), { httpOnly: true, secure: url.protocol === 'https:', sameSite: 'lax', path: '/api/owner', maxAge: 600 });
  return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID!, redirect_uri: `${url.origin}/`, response_type: 'id_token', scope: 'openid email', state, nonce, prompt: 'select_account',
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

const bytes = (text: string) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
type Key = JsonWebKey & { kid?: string };

/** What a token says, or null when none of these keys signed it. */
export async function openToken(token: string, keys: Key[]): Promise<Claims | null> {
  try {
    const [head, body, signature] = token.split('.') as [string, string, string];
    const read = (part: string) => JSON.parse(new TextDecoder().decode(bytes(part)));
    const { alg, kid } = read(head);
    const jwk = keys.find((key) => key.kid === kid);
    if (alg !== 'RS256' || !jwk) return null;
    const rsa = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
    const key = await crypto.subtle.importKey('jwk', jwk, rsa, false, ['verify']);
    return (await crypto.subtle.verify(rsa, key, bytes(signature), new TextEncoder().encode(`${head}.${body}`))) ? read(body) : null;
  } catch {
    return null;
  }
}

/** Finishes the sign-in. The token came through the browser, so its signature is checked with Google's public keys. */
export async function answerGoogle(cookies: AstroCookies, answer: { token: string; state: string }): Promise<string | null> {
  const waiting = cookies.get(WAITING)?.value;
  cookies.delete(WAITING, { path: '/api/owner' });
  if (!waiting) return null;
  const { state, nonce } = JSON.parse(waiting) as { state: string; nonce: string };
  if (!state || !nonce || state !== answer.state) return null;
  const response = await fetch('https://www.googleapis.com/oauth2/v3/certs', { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`Google keys: ${response.status}`);
  const claims = await openToken(answer.token, ((await response.json()) as { keys: Key[] }).keys);
  return claims && acceptClaims(claims, { client: env.GOOGLE_CLIENT_ID!, nonce, owners: owners(), now: Date.now() });
}
