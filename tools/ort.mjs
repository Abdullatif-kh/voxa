/** Copies the program that runs models in the browser (ONNX Runtime Web, MIT) from node_modules to the site. */
import { cpSync, mkdirSync, readFileSync, rmSync } from 'node:fs';

const from = new URL('../node_modules/onnxruntime-web/', import.meta.url);
const { version } = JSON.parse(readFileSync(new URL('package.json', from), 'utf8'));
const all = new URL('../public/ort/', import.meta.url);
const to = new URL(`${version}/`, all);
rmSync(all, { recursive: true, force: true });
mkdirSync(to, { recursive: true });
for (const file of ['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) cpSync(new URL(`dist/${file}`, from), new URL(file, to));
