import cloudflare from '@astrojs/cloudflare';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';

export default defineConfig({
  output: 'server',
  adapter: cloudflare({ imageService: 'passthrough' }),
  session: false, // Voxa keeps its own sessions in D1
  vite: { plugins: [tailwindcss()] },
  devToolbar: { enabled: false },
});
