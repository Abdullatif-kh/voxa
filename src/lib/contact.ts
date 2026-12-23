/** Doctors' emails and phone numbers. The database never holds them as readable text:
 *  a keyed hash finds the account, and an encrypted copy is opened only to show it or to send a code. */
import { decrypt, encrypt, keyedHash } from './crypto';
import { one } from './db';

export const emailHash = (email: string) => keyedHash(`email:${email.trim().toLowerCase()}`);
export const seal = async (text: string) => (text ? encrypt(text) : '');
export const unseal = async (sealed: string | null) => (sealed ? decrypt(sealed) : '');

export async function contactOf(userId: string): Promise<{ email: string; phone: string }> {
  const row = await one<{ email_sealed: string; phone: string }>('SELECT email_sealed, phone FROM users WHERE id = ?', userId);
  return { email: await unseal(row?.email_sealed ?? ''), phone: await unseal(row?.phone ?? '') };
}
