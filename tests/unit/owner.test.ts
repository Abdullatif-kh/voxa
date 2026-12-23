import { expect, test, vi } from 'vitest';
vi.mock('cloudflare:workers', () => ({ env: {} }));
const { acceptClaims } = await import('~/lib/owner');

test('Google only opens the page for the owner, and only for this sign-in', () => {
  const want = { client: 'voxa', nonce: 'n1', owners: ['me@example.test'], now: 1_000_000 };
  const good = { iss: 'https://accounts.google.com', aud: 'voxa', exp: 2_000, nonce: 'n1', email: 'Me@example.test', email_verified: true };
  expect(acceptClaims(good, want)).toBe('me@example.test');
  for (const bad of [{ iss: 'https://evil.example' }, { aud: 'another' }, { exp: 999 }, { nonce: 'n2' }, { nonce: undefined }, { email: 'you@example.test' }, { email_verified: false }, { email: undefined }]) expect(acceptClaims({ ...good, ...bad }, want)).toBeNull();
});
