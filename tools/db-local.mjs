/** Creates or updates the database on your own computer. `npm run dev` runs it first.
 *
 * It runs `cf d1 migrations apply`. That command sometimes finishes its work and then never exits,
 * so this waits for its answer, not for its end.
 */
import { spawn, spawnSync } from 'node:child_process';

const DATABASE = '5d0c1a2e-7b34-4c56-8d90-1a2b3c4d5e6f'; // LOCAL_DATABASE in cloudflare.config.ts
const windows = process.platform === 'win32';
const command = spawn(process.execPath, ['node_modules/cf/bin/cf', 'd1', 'migrations', 'apply', DATABASE, '--local', '--persist-to', process.argv[2] ?? '.cloudflare/state'],
  { stdio: ['ignore', 'pipe', 'inherit'], detached: !windows });

function stop() {
  if (command.exitCode !== null) return;
  if (windows) spawnSync('taskkill', ['/PID', String(command.pid), '/T', '/F'], { stdio: 'ignore' });
  else process.kill(-command.pid, 'SIGKILL');
}
function finish(code, text) {
  console.log(text);
  process.exit(code);
}

let answer = '';
command.stdout.on('data', (data) => {
  answer += data;
  const list = /^\[[\s\S]*\]\s*$/m.exec(answer)?.[0];
  let migrations;
  try { migrations = JSON.parse(list); } catch { return; } // not complete yet
  if (!Array.isArray(migrations) || migrations.some((m) => m.status !== '✅')) return; // cf reports the failure itself
  setTimeout(() => { stop(); finish(0, 'The local database is ready.'); }, 3000);
});
command.on('close', (code) => finish(code ?? 1, code === 0 ? 'The local database is ready.' : `${answer}\nThe local database could not be prepared.`));
process.on('SIGINT', () => { stop(); process.exit(130); });
