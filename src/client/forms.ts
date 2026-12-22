/** Sends any <form data-send="/api/…"> as JSON, and shows problems next to the field they belong to. */
import { api, ApiError, busy, local, t } from './dom';

const HINTS: Record<string, string> = {
  name: t('Write at least two letters.', 'اكتب حرفين على الأقل.'),
  hospital: t('Write the name of the hospital.', 'اكتب اسم المستشفى.'),
  email: t('Write a full email address.', 'اكتب البريد كاملًا.'),
  phone: t('Write the number with its country code, such as +966.', 'اكتب الرقم مع رمز الدولة، مثل ‎+966.'),
  password: t('Use at least 10 characters.', 'استخدم 10 أحرف على الأقل.'),
  code: t('The code has 6 digits.', 'الرمز من 6 أرقام.'),
  key: t('The key has at least 16 characters.', 'المفتاح 16 حرفًا على الأقل.'),
};

export function wire<T extends Record<string, unknown>>(form: HTMLFormElement, done: (answer: T) => void | Promise<void>): void {
  const problem = form.querySelector<HTMLElement>('.error');
  const clear = () => {
    if (problem) problem.hidden = true;
    form.querySelectorAll('[aria-invalid]').forEach((i) => i.removeAttribute('aria-invalid'));
  };
  form.noValidate = true;
  form.addEventListener('input', clear);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    clear();
    const fail = (text: string, field?: string) => {
      const input = field ? form.querySelector<HTMLInputElement>(`[name="${field}"]`) : null;
      input?.setAttribute('aria-invalid', 'true');
      input?.focus();
      if (problem) {
        problem.textContent = text;
        problem.hidden = false;
      }
    };
    const empty = [...form.elements].find((i): i is HTMLInputElement => i instanceof HTMLInputElement && !i.disabled && i.offsetParent !== null && !i.checkValidity());
    if (empty) return fail(empty.value ? (HINTS[empty.name] ?? empty.validationMessage) : t('Please fill this in.', 'املأ هذا الحقل.'), empty.name);
    const button = form.querySelector<HTMLButtonElement>('button[type="submit"], button:not([type])')!;
    void busy(button, async () => {
      try {
        await done(await api<T>(form.dataset.method ?? 'POST', form.dataset.send!, Object.fromEntries(new FormData(form))));
      } catch (error) {
        if (!(error instanceof ApiError)) throw error;
        fail((error.code === 'invalid' && HINTS[error.field ?? '']) || error.message, error.field || (error.code === 'email_taken' ? 'email' : undefined));
      }
    });
  });
}

export const go = (answer: { next?: string }) => { location.href = local(answer.next ?? '/app'); };

document.querySelectorAll<HTMLFormElement>('form[data-go]').forEach((form) => wire<{ next?: string; shown?: string; unsent?: boolean }>(form, (answer) => {
  if (answer.shown) sessionStorage.setItem('voxa-code', answer.shown); // only on a developer's own computer
  if (answer.unsent) sessionStorage.setItem('voxa-unsent', '1');
  go(answer);
}));
