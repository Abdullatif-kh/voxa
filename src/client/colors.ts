/** Region colours. Orange is kept for the finding itself, and the rest stay in the brand's blues. */
const COLORS: Record<string, string> = {
  edema: '#BBD6F8',
  core: '#FFC2AE',
  enhancing: '#FF4F1F',
  whole: '#FFFFFF',
  canal: '#5C9BE0',
};
const FALLBACK = ['#FF4F1F', '#BBD6F8', '#FFC2AE', '#5C9BE0'];

export function hexOf(key: string): string {
  if (COLORS[key]) return COLORS[key];
  if (/^v\d+$/.test(key)) return Number(key.slice(1)) % 2 ? '#BBD6F8' : '#8DB9EC';
  if (/^n\d+$/.test(key)) return '#FF4F1F';
  if (/^d\d+$/.test(key)) return '#E6EEF8';
  let sum = 0;
  for (const c of key) sum += c.charCodeAt(0);
  return FALLBACK[sum % FALLBACK.length]!;
}

export const rgbOf = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
