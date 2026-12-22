import { bindings, defineConfig } from 'cf/config';

// Only for work on your own computer. On Cloudflare the database is found by its name.
const LOCAL_DATABASE = '5d0c1a2e-7b34-4c56-8d90-1a2b3c4d5e6f';

export default defineConfig({
  worker: ({ mode }) => ({
    name: 'voxa',
    compatibilityDate: '2026-12-01',
    observability: { enabled: true },
    env: {
      // Both are created for you on the first deploy.
      DB: bindings.d1(mode === 'production' && !process.env.VOXA_LOCAL ? { name: 'voxa' } : { name: 'voxa', id: LOCAL_DATABASE }),
      FILES: bindings.r2({ name: 'voxa-files' }),
      EMAIL: bindings.sendEmail(),
      // The address that sends codes, such as hello@your-domain.com. Leave it empty until Cloudflare Email Service is set up.
      EMAIL_FROM: bindings.text(''),
      // 32 random bytes in base64. It protects model keys and scan links.
      ENCRYPTION_KEY: bindings.secret(),
    },
  }),
});
