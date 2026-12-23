import { existsSync } from 'node:fs';
import { bindings, defineConfig } from 'cf/config';

// Your own addresses. They are read from .env.deploy, which is never committed. See .env.deploy.example.
if (existsSync('.env.deploy')) process.loadEnvFile('.env.deploy');
const { VOXA_DOMAIN = '', VOXA_OWNER_DOMAIN = '', VOXA_OWNER_EMAIL = '', VOXA_GOOGLE_CLIENT_ID = '', VOXA_EMAIL_FROM = '', VOXA_EMAIL_SERVICE = '', VOXA_DEMO_MODELS = '' } = process.env;

// Only for work on your own computer. On Cloudflare the database is found by its name.
const LOCAL_DATABASE = '5d0c1a2e-7b34-4c56-8d90-1a2b3c4d5e6f';

export default defineConfig({
  worker: ({ mode }) => {
    const local = mode !== 'production' || Boolean(process.env.VOXA_LOCAL);
    return {
      name: 'voxa',
      compatibilityDate: '2026-12-01',
      observability: { enabled: true },
      ...(!local && VOXA_DOMAIN ? { domains: [VOXA_DOMAIN, VOXA_OWNER_DOMAIN].filter(Boolean) } : {}),
      env: {
        // Both are created for you on the first deploy.
        DB: bindings.d1(local ? { name: 'voxa', id: LOCAL_DATABASE } : { name: 'voxa' }),
        FILES: bindings.r2({ name: 'voxa-files' }),
        EMAIL: bindings.sendEmail(),
        // The address that sends codes. Empty until an email service is set up.
        EMAIL_FROM: bindings.text(local ? '' : VOXA_EMAIL_FROM),
        ...(!local && VOXA_EMAIL_SERVICE === 'resend' ? { RESEND_KEY: bindings.secret() } : {}),
        // The site owner's page: its domain, and the Google account that may open it.
        OWNER_DOMAIN: bindings.text(local ? 'admin.localhost' : VOXA_OWNER_DOMAIN),
        OWNER_EMAIL: bindings.text(local ? '' : VOXA_OWNER_EMAIL),
        GOOGLE_CLIENT_ID: bindings.text(local ? '' : VOXA_GOOGLE_CLIENT_ID),
        ...(!local && VOXA_GOOGLE_CLIENT_ID ? { GOOGLE_CLIENT_SECRET: bindings.secret() } : {}),
        // 32 random bytes in base64. It protects emails, model keys and scan links. Never change it: without it nobody can sign in.
        ENCRYPTION_KEY: bindings.secret(),
        // The open models that the demo uses, separated by commas. On your own computer: npm run models
        DEMO_MODELS: bindings.text(local ? 'http://127.0.0.1:8801,http://127.0.0.1:8802,http://127.0.0.1:8803' : VOXA_DEMO_MODELS),
        ...(local ? { DEMO_MODEL_KEY: bindings.text('only-for-this-computer') } : VOXA_DEMO_MODELS ? { DEMO_MODEL_KEY: bindings.secret() } : {}),
        // Shows email codes on screen, because no email is sent from your own computer. VOXA_NO_EMAIL=1 tries the site without email. Always off on Cloudflare.
        SHOW_CODES: bindings.text(local && !process.env.VOXA_NO_EMAIL ? 'true' : ''),
        // Lets you connect a model server that runs on this computer. Always off on Cloudflare.
        ALLOW_LOCAL_MODELS: bindings.text(local ? 'true' : ''),
      },
    };
  },
});
