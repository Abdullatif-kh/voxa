declare namespace App {
  interface Locals {
    lang: 'en' | 'ar';
    path: string; // the address without the language prefix
    user: import('./lib/auth').SessionUser | null;
  }
}

/** The bindings of cloudflare.config.ts. Typed here so Cloudflare's types do not replace the browser's. */
declare module 'cloudflare:workers' {
  export const env: {
    DB: import('@cloudflare/workers-types').D1Database;
    FILES: import('@cloudflare/workers-types').R2Bucket;
    EMAIL: import('@cloudflare/workers-types').SendEmail;
    EMAIL_FROM: string;
    ENCRYPTION_KEY: string;
    SHOW_CODES?: string; // local work only, see cloudflare.config.ts
    ALLOW_LOCAL_MODELS?: string; // local work only, see cloudflare.config.ts
  };
}

declare module 'jpeg-lossless-decoder-js' {
  export class Decoder {
    decompress(buffer: ArrayBuffer, offset: number, length: number): ArrayBuffer;
  }
}
declare module '@cornerstonejs/codec-openjpeg/decodewasmjs';
declare module '@cornerstonejs/codec-charls/decodewasmjs';
declare module '*?url' {
  const url: string;
  export default url;
}
