/** The picture a person puts on their account. Colleagues in the same hospital can see it. */
export const photoKey = (hospitalId: string, userId: string) => `photos/${hospitalId}/${userId}`;
export const photoUrl = (userId: string, changed: number) => (changed ? `/api/members/${userId}/photo?v=${changed}` : '');

/** The file says what it is by its first bytes, whatever its name says. */
export function pictureType(data: ArrayBuffer): string | null {
  const b = new Uint8Array(data, 0, Math.min(12, data.byteLength));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP') return 'image/webp';
  return null;
}
