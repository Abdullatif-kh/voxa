import cloudflare from '@astrojs/cloudflare';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';

export default defineConfig({
  output: 'server',
  adapter: cloudflare({ imageService: 'passthrough' }),
  session: false, // Voxa keeps its own sessions in D1
  // Lets a model in the browser use several processor cores. public/_headers does the same on Cloudflare.
  vite: { plugins: [tailwindcss()], worker: { format: 'es' }, optimizeDeps: { include: ['onnxruntime-web/wasm'] }, server: { headers: { 'Cross-Origin-Embedder-Policy': 'require-corp' } } },
  devToolbar: { enabled: false },
});
