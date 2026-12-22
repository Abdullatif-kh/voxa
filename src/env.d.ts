type SessionUser = import('./lib/auth').SessionUser;

declare namespace App {
  interface Locals {
    lang: 'en' | 'ar';
    path: string; // the address without the language prefix
    user: SessionUser | null;
  }
}

/** The bindings of cloudflare.config.ts. */
declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    FILES: R2Bucket;
    EMAIL: SendEmail;
    EMAIL_FROM: string;
    ENCRYPTION_KEY: string;
    SHOW_CODES?: string; // local work only, from .dev.vars
    ALLOW_LOCAL_MODELS?: string; // local work only, from .dev.vars
  }
}
