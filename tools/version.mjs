/** One version number for the site and the model server.
 *
 *    node tools/version.mjs              check that every file agrees (GitHub runs this)
 *    node tools/version.mjs minor        next version (patch, minor or major), written everywhere
 *    node tools/version.mjs 1.5.0-rc.1   a test version, or your own edition: 1.5.0-yourname.1
 *
 * Which one is right: VERSIONING.md
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const NUMBER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-[a-z][a-z0-9]*\.[1-9]\d*)?$/i;
const SERVER = 'models/voxa_models/__init__.py';
const path = (name) => new URL(`../${name}`, import.meta.url);
const read = (name) => readFileSync(path(name), 'utf8');

/** The version to write. Throws if `wanted` may not follow `now`. */
export function nextVersion(now, wanted) {
  const [core, test] = now.split('-');
  const [a, b, c] = core.split('.').map(Number);
  const steps = { major: `${a + 1}.0.0`, minor: `${a}.${b + 1}.0`, patch: `${a}.${b}.${c + 1}` };
  if (Object.hasOwn(steps, wanted)) {
    if (test) throw new Error(`${now} is a test version. Finish it with ${core}, or name the next one in full.`);
    return steps[wanted];
  }
  if (!NUMBER.test(wanted)) throw new Error('Write patch, minor or major, or a version such as 1.5.0 or 1.5.0-rc.1.');
  const [newCore, newTest] = wanted.split('-');
  if (test && newCore === core) {
    const [name, n] = test.split('.');
    const [newName, newN] = newTest?.split('.') ?? [];
    if (newName === name && Number(newN) !== Number(n) + 1) throw new Error(`After ${now} comes ${core}-${name}.${Number(n) + 1} or ${core}.`);
    return wanted;
  }
  if (!Object.values(steps).includes(newCore)) throw new Error(`After ${now} comes ${Object.values(steps).reverse().join(', ')}. See VERSIONING.md.`);
  return wanted;
}

function write(version) {
  for (const name of ['package.json', 'package-lock.json']) {
    const data = JSON.parse(read(name));
    data.version = version;
    if (data.packages) data.packages[''].version = version;
    writeFileSync(path(name), `${JSON.stringify(data, null, 2)}\n`);
  }
  writeFileSync(path(SERVER), read(SERVER).replace(/__version__ = ".*"/, `__version__ = "${version}"`));
}

function disagreeing(version) {
  const lock = JSON.parse(read('package-lock.json'));
  return [
    [NUMBER.test(version), 'package.json'],
    [lock.version === version && lock.packages[''].version === version, 'package-lock.json'],
    [read(SERVER).includes(`__version__ = "${version}"`), SERVER],
    [read('CHANGELOG.md').includes(`## [${version}] - `), 'CHANGELOG.md'],
  ].filter(([agrees]) => !agrees).map(([, name]) => name);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const now = JSON.parse(read('package.json')).version;
  const wanted = process.argv[2];
  try {
    if (wanted) {
      const version = nextVersion(now, wanted);
      write(version);
      console.log(`Set ${version}. Now describe the changes in CHANGELOG.md.`);
    } else {
      const wrong = disagreeing(now);
      console.log(`Version ${now}: ${wrong.length ? `not updated in ${wrong.join(', ')}` : 'everything agrees'}`);
      process.exitCode = wrong.length ? 1 : 0;
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
