/** Starts the three open models on this computer, for the demo: npm run models
 *  Ctrl+C stops them. Set VOXA_PYTHON to use a Python of your choice. */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const own = process.platform === 'win32' ? ['Scripts', 'python.exe'] : ['bin', 'python'];
const cache = process.env.VOXA_WEIGHTS || join(homedir(), '.cache', 'voxa');
const python = process.env.VOXA_PYTHON || [join('models', '.venv', ...own), join(cache, 'venv', ...own)].find(existsSync) || 'python';
const MODELS = [['brats-segresnet', 8801], ['mammoscreen', 8802], ['chest-xray', 8803]];

const running = MODELS.map(([model, port]) => {
  const child = spawn(python, ['-m', 'uvicorn', 'voxa_models.server:app', '--host', '127.0.0.1', '--port', String(port), '--log-level', 'warning'], {
    cwd: 'models', stdio: 'inherit', env: { ...process.env, VOXA_MODEL: model, VOXA_KEY: 'only-for-this-computer' },
  });
  child.on('exit', (code) => console.log(`${model} stopped (${code})`));
  console.log(`${model}: http://127.0.0.1:${port}`);
  return child;
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => running.forEach((child) => child.kill()));
