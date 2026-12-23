import type { Text } from './tasks';

export type Lang = 'en' | 'ar';

/** t('Hello', 'مرحبًا') or t(pair) returns the text in the page's language. */
export function translator(lang: Lang) {
  return (en: string | Text, ar?: string): string => {
    const [first, second] = typeof en === 'string' ? [en, ar ?? en] : en;
    return lang === 'ar' ? second : first;
  };
}

export const localPath = (lang: Lang, path: string) => (lang === 'ar' ? `/ar${path === '/' ? '' : path}` : path);

const locale = (lang: Lang) => (lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB');

export const formatDate = (lang: Lang, at: number, withTime = false) =>
  new Intl.DateTimeFormat(locale(lang), { dateStyle: 'medium', ...(withTime ? { timeStyle: 'short' } : {}) }).format(at);

export const formatNumber = (lang: Lang, value: number) => new Intl.NumberFormat(locale(lang)).format(value);

/** A list the way people say it: "T1, T2 and FLAIR". */
export const listed = (items: string[], lang: Lang): string =>
  lang === 'ar' ? items.join(' و') : items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
