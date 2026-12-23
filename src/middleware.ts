import { defineMiddleware } from 'astro:middleware';
import { readSession } from '~/lib/auth';
import { localPath, type Lang } from '~/lib/i18n';
import { isOwnerDomain, readOwner } from '~/lib/owner';

const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

export const onRequest = defineMiddleware(async (context, next) => {
  const { url, request, cookies, locals } = context;
  // Online, everything travels encrypted. Your own computer has no certificate, so it stays as it is.
  if (url.protocol === 'http:' && !/(^|\.)localhost$|^127\.|^\[::1\]$/.test(url.hostname)) return Response.redirect(url.href.replace('http:', 'https:'), 308);
  const isApi = url.pathname.startsWith('/api/');
  const arabic = url.pathname === '/ar' || url.pathname.startsWith('/ar/');

  const lang: Lang = arabic || (isApi && cookies.get('lang')?.value === 'ar') ? 'ar' : 'en';
  locals.lang = lang;
  locals.path = arabic ? url.pathname.slice(3) || '/' : url.pathname;
  locals.user = null;
  locals.owner = null;

  // The owner's page has its own domain. Neither side can be opened from the other.
  const ownerSide = isOwnerDomain(url.hostname);
  const ownerPath = locals.path === '/owner' || url.pathname.startsWith('/api/owner/');
  if (ownerSide ? isApi && !ownerPath : ownerPath) return new Response('Not found', { status: 404 });

  // Model servers call back without cookies. Every other change must come from this site.
  if (isApi && !['GET', 'HEAD'].includes(request.method) && !url.pathname.startsWith('/api/callback/')) {
    if (request.headers.get('origin') !== url.origin) return Response.json({ error: 'Wrong origin' }, { status: 403 });
  }

  if (ownerSide) locals.owner = await readOwner(cookies);
  else locals.user = await readSession(cookies);
  const inApp = locals.path === '/app' || locals.path.startsWith('/app/');
  if (inApp && !locals.user) return context.redirect(localPath(lang, '/signin'));
  if (inApp && locals.user?.status === 'pending') return context.redirect(localPath(lang, '/verify'));

  if (!isApi && request.method === 'GET') {
    cookies.set('lang', lang, { path: '/', maxAge: 31_536_000, sameSite: 'lax', secure: url.protocol === 'https:' });
  }

  if (ownerSide && !isApi) {
    if (locals.path !== '/') return context.redirect(arabic ? '/ar' : '/');
    locals.path = '/owner';
  }
  const response = arabic || (ownerSide && !isApi) ? await next(new URL(locals.path + url.search, url)) : await next();
  const headers = new Headers(response.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'same-origin');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Permissions-Policy', `camera=(), microphone=(${inApp ? 'self' : ''}), geolocation=()`); // the microphone is only for writing notes and reports by voice
  // Both let a model in the browser use several processor cores.
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
  if (!import.meta.env.DEV) headers.set('Content-Security-Policy', CSP);
  if (url.protocol === 'https:') headers.set('Strict-Transport-Security', 'max-age=31536000');
  if (inApp || isApi || ownerSide) headers.set('Cache-Control', headers.get('Cache-Control') ?? 'no-store');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
});
