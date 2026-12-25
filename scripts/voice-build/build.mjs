import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const here = import.meta.dirname;
const work = resolve(here, '../../.work/voice-build');
const cache = join(work, 'cache');
const result = join(work, 'result');
const sources = JSON.parse(readFileSync(join(here, 'sources.json'), 'utf8'));
const mode = process.argv[2] ?? '--verify';
if (!['--verify', '--fetch', '--configure', '--build'].includes(mode)) {
  throw Error('Expected --verify, --fetch, --configure or --build');
}

mkdirSync(join(cache, 'deps'), { recursive: true });
for (const [name, [url, ...digests]] of Object.entries(sources)) {
  const path = join(cache, name);
  const missing = !existsSync(path);
  let bytes;
  if (missing) {
    if (mode !== '--fetch') throw Error('Missing ' + name + '. Run --fetch to prepare the cache.');
    const response = await fetch(url);
    if (!response.ok) throw Error(name + ' HTTP ' + response.status);
    bytes = Buffer.from(await response.arrayBuffer());
  } else {
    bytes = readFileSync(path);
  }
  const hash = createHash('sha256').update(bytes).digest('hex');
  if (!digests.includes(hash)) throw Error('Unexpected SHA256 for ' + name + ' ' + hash);
  if (missing) writeFileSync(path, bytes, { flag: 'wx' });
  console.log(hash, name);
}

if (mode === '--build' || mode === '--configure') {
  mkdirSync(result, { recursive: true });
  const mount = (path, target, flags = ',readonly') =>
    'type=bind,source=' + path.replaceAll('\\', '/') + ',target=' + target + flags;
  execFileSync('docker', [
    'run', '--rm', '--network=none', '--pull=never', '--cpus=8',
    '--mount', mount(cache, '/cache'),
    '--mount', mount(here, '/scripts'),
    '--mount', mount(result, '/output', ''),
    'emscripten/emsdk@sha256:86537645c51e44899812d29820ee3b64b96c321ebb2aba4416a04ceeb1bcde62',
    'bash', '/scripts/build.sh', mode,
  ], { stdio: 'inherit' });
  if (mode === '--build') await import('./install.mjs');
}
