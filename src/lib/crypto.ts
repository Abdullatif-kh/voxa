import { env } from 'cloudflare:workers';

const encoder = new TextEncoder();
const ITERATIONS = 100_000; // the most Cloudflare Workers allows for PBKDF2

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

export function randomToken(bytes = 32): string {
  return toBase64(crypto.getRandomValues(new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

export const newId = (prefix: string) => `${prefix}_${randomToken(12)}`;

/** Six digits, without the small bias of a plain remainder. */
export function randomCode(): string {
  const limit = Math.floor(2 ** 32 / 1_000_000) * 1_000_000;
  let n: number;
  do n = crypto.getRandomValues(new Uint32Array(1))[0]!;
  while (n >= limit);
  return String(n % 1_000_000).padStart(6, '0');
}

export async function sha256(text: string): Promise<string> {
  return toBase64(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(text))));
}

export function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

async function derive(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
  return toBase64(new Uint8Array(bits));
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${ITERATIONS}$${toBase64(salt)}$${await derive(password, salt, ITERATIONS)}`;
}

export async function checkPassword(password: string, stored: string): Promise<boolean> {
  const [, iterations, salt, hash] = stored.split('$');
  if (!iterations || !salt || !hash) return false;
  return sameText(await derive(password, fromBase64(salt), Number(iterations)), hash);
}

/** Used when no account matches, so a wrong email takes as long as a wrong password. */
export const DUMMY_HASH = `pbkdf2$${ITERATIONS}$${toBase64(new Uint8Array(16))}$${toBase64(new Uint8Array(32))}`;

const secretKey = () => {
  const raw = fromBase64(env.ENCRYPTION_KEY || '');
  if (raw.length !== 32) throw new Error('ENCRYPTION_KEY must be 32 bytes in base64.');
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
};

export async function encrypt(text: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await secretKey(), encoder.encode(text));
  return `${toBase64(iv)}.${toBase64(new Uint8Array(data))}`;
}

export async function decrypt(text: string): Promise<string> {
  const [iv, data] = text.split('.');
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(iv!) }, await secretKey(), fromBase64(data!));
  return new TextDecoder().decode(plain);
}

/** Always the same for the same text, and useless without ENCRYPTION_KEY. */
export async function keyedHash(text: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', fromBase64(env.ENCRYPTION_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return toBase64(new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(text)))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

/** A signature that lets the model server download one file until a set time, without an account. */
export const signFile = (fileId: string, until: number) => keyedHash(`file:${fileId}:${until}`);
