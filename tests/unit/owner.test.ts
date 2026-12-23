import { expect, test, vi } from 'vitest';
vi.mock('cloudflare:workers', () => ({ env: {} }));
const { acceptClaims, openToken } = await import('~/lib/owner');

test('Google only opens the page for the owner, and only for this sign-in', () => {
  const want = { client: 'voxa', nonce: 'n1', owners: ['me@example.test'], now: 1_000_000 };
  const good = { iss: 'https://accounts.google.com', aud: 'voxa', exp: 2_000, nonce: 'n1', email: 'Me@example.test', email_verified: true };
  expect(acceptClaims(good, want)).toBe('me@example.test');
  for (const bad of [{ iss: 'https://evil.example' }, { aud: 'another' }, { exp: 999 }, { nonce: 'n2' }, { nonce: undefined }, { email: 'you@example.test' }, { email_verified: false }, { email: undefined }]) expect(acceptClaims({ ...good, ...bad }, want)).toBeNull();
});

test('a token opens only with the key that signed it', async () => {
  const rsa = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) };
  const make = () => crypto.subtle.generateKey(rsa, true, ['sign', 'verify']);
  const [google, other] = [await make(), await make()];
  const open = async (pair: CryptoKeyPair) => ({ ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k1' });
  const text = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const sign = async (head: object, body: object) => {
    const start = `${text(head)}.${text(body)}`;
    return `${start}.${Buffer.from(await crypto.subtle.sign(rsa, google.privateKey, Buffer.from(start))).toString('base64url')}`;
  };
  const token = await sign({ alg: 'RS256', kid: 'k1' }, { email: 'me@example.test' });
  const [head, , signature] = token.split('.');
  expect(await openToken(token, [await open(google)])).toEqual({ email: 'me@example.test' });
  expect(await openToken(token, [await open(other)])).toBeNull();
  expect(await openToken(`${head}.${text({ email: 'you@example.test' })}.${signature}`, [await open(google)])).toBeNull();
  expect(await openToken(await sign({ alg: 'none', kid: 'k1' }, {}), [await open(google)])).toBeNull();
  for (const bad of ['', 'a.b.c', token.slice(0, -4)]) expect(await openToken(bad, [await open(google)])).toBeNull();
});
