import { api, busy, local } from './dom';

/** Any button with data-demo opens a private demo. */
document.querySelectorAll<HTMLButtonElement>('[data-demo]').forEach((button) =>
  button.addEventListener('click', () => busy(button, async () => { location.href = local((await api<{ next: string }>('POST', '/api/demo')).next); })),
);
