import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../../', import.meta.url));
const result = join(root, '.work/voice-build/result');
const destination = join(root, 'public/winter/voice/runtime');
const read = file => readFileSync(join(result, file), 'utf8');
const main = 'sherpa-onnx-wasm-kws-main';
const pinyin = join(root, 'node_modules/pinyin-pro');
const { version } = JSON.parse(readFileSync(join(pinyin, 'package.json'), 'utf8'));
const license = readFileSync(join(pinyin, 'LICENSE'), 'utf8').replaceAll('\r\n', '\n');

// Drop the upstream demo phrases. Only the user's local configuration is used.
const wrapper = read('sherpa-onnx-kws.js');
const begin = wrapper.indexOf('function createKws(Module, myConfig) {');
const end = wrapper.indexOf("if (typeof process == 'object'", begin);
if (begin < 0 || end < 0) throw Error('Unexpected sherpa-onnx KWS wrapper');
const files = {
  'sherpa-onnx-kws.js': wrapper.slice(0, begin) +
    '// Modified for 粉金雪夜. The caller supplies all model options and cues.\n' +
    'function createKws(Module, myConfig) {\n  return new Kws(myConfig, Module);\n}\n\n' +
    wrapper.slice(end),
  'NOTICES.txt': read('NOTICES.txt').trimEnd() +
    '\n\n=== pinyin-pro ' + version + ' (application dependency) ===\n\n' + license.trimEnd() + '\n',
};
for (const ext of ['js', 'wasm', 'data']) {
  const name = main + '.' + ext;
  files[name] = readFileSync(join(result, name));
}
if (!WebAssembly.validate(files[main + '.wasm']) || files[main + '.data'].length !== 4734823) {
  throw Error('Incomplete KWS binary or unexpected model data');
}
mkdirSync(destination, { recursive: true });
for (const [name, content] of Object.entries(files)) writeFileSync(join(destination, name), content);
