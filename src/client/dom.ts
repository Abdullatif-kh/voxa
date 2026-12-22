import { translator } from '~/lib/i18n';

export const lang = document.documentElement.lang === 'ar' ? 'ar' : 'en';
export const t = translator(lang);
export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Finds a named part inside a component: data-id="name". */
export function byId(root: ParentNode, id: string): HTMLElement {
  const found = root.querySelector<HTMLElement>(`[data-id="${id}"]`);
  if (!found) throw new Error(`Missing part: ${id}`);
  return found;
}

/** Builds an element. Text is always added as text, never as HTML. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, attributes: Record<string, string> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

export const local = (path: string) => (lang === 'ar' ? `/ar${path === '/' ? '' : path}` : path);

export class ApiError extends Error {
  constructor(message: string, readonly code: string, readonly field?: string) {
    super(message);
  }
}

const PART = 20 * 1024 * 1024;

/** Sends one image of a case. A large volume goes up in parts. */
export async function sendFile(caseId: string, role: string, blob: Blob, progress: (part: number) => void): Promise<void> {
  const url = `/api/cases/${caseId}/files?role=${role}`;
  if (blob.size <= PART) return void (await api('PUT', url, blob));
  const { file, upload } = await api<{ file: string; upload: string }>('POST', url, { parts: [] });
  const place = `${url}&file=${file}&upload=${encodeURIComponent(upload)}`;
  const parts: unknown[] = [];
  for (let at = 0; at < blob.size; at += PART) {
    parts.push(await api('PUT', `${place}&part=${parts.length + 1}`, blob.slice(at, at + PART)));
    progress(Math.min(1, (at + PART) / blob.size));
  }
  await api('POST', place, { parts });
}

export async function api<T = Record<string, unknown>>(method: string, url: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, body instanceof Blob ? { method, body } : { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });
  } catch {
    throw new ApiError(t('No connection. Check your internet and try again.', 'لا يوجد اتصال. تحقق من الإنترنت وحاول مرة أخرى.'), 'offline');
  }
  const data = (await response.json().catch(() => ({}))) as { error?: string; code?: string; field?: string };
  if (!response.ok) throw new ApiError(data.error ?? t('Something went wrong. Please try again.', 'حدث خطأ. حاول مرة أخرى.'), data.code ?? 'server', data.field);
  return data as T;
}

/** A short message at the bottom of the screen. */
export function toast(message: string): void {
  document.querySelector('.toast')?.remove();
  const node = el('div', { class: 'toast', role: 'status' }, message);
  document.body.append(node);
  setTimeout(() => node.remove(), 4500);
}

/** Runs an action from a button, and keeps it from being pressed twice. */
export async function busy(button: HTMLButtonElement, work: () => Promise<void>): Promise<void> {
  if (button.disabled) return;
  button.disabled = true;
  try {
    await work();
  } catch (error) {
    toast(error instanceof ApiError ? error.message : t('Something went wrong. Please try again.', 'حدث خطأ. حاول مرة أخرى.'));
    if (!(error instanceof ApiError)) console.error(error);
  } finally {
    button.disabled = false;
  }
}
