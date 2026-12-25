import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';

const runtime = 'winter/voice/runtime/';
export const modelFiles = [
  'sherpa-onnx-kws.js',
  'sherpa-onnx-wasm-kws-main.js',
  'sherpa-onnx-wasm-kws-main.data',
  'sherpa-onnx-wasm-kws-main.wasm',
].map(file => runtime + file);

// Do not ship extra pictures, sample recordings or experimental models
// that happen to share the folders with the approved assets.
export const staticFiles = new Set([
  'fonts/invitation.woff2','fonts/snow.woff2','fonts/GREAT-VIBES-LICENSE.txt','fonts/NOTO-LICENSE.txt',
  'memories/dust.webp',...Array.from({length:13},(_,i)=>'memories/'+String(i).padStart(2,'0')+'.webp'),
  'winter/aurora.webp','winter/sky.webp','winter/vapor.webp','winter/running-club-badge.webp',
  'winter/CONSTELLATIONS-LICENSE.txt','winter/figures/doria.glb','winter/figures/lubu.glb',
  'winter/voice/icon.svg','winter/voice/icon-192.png','winter/voice/icon-512.png',
  'winter/voice/manifest.webmanifest','winter/voice/kws-worker.js','winter/voice/capture.js',
  'mediapipe/hand_landmarker.task',
  'mediapipe/wasm/vision_wasm_internal.js','mediapipe/wasm/vision_wasm_internal.wasm',
  'mediapipe/wasm/vision_wasm_module_internal.js','mediapipe/wasm/vision_wasm_module_internal.wasm',
  'mediapipe/wasm/vision_wasm_nosimd_internal.js','mediapipe/wasm/vision_wasm_nosimd_internal.wasm',
  runtime+'NOTICES.txt', ...modelFiles,
]);

export function bundledAsset(name,isDirectory=false) {
  return isDirectory
    ? [...staticFiles].some(file=>file.startsWith(name+'/'))
    : staticFiles.has(name);
}

export function writeOffline(dir, complete=true) {
  const template = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
  const hash = createHash('sha256').update(template).update(String(complete));
  const paths = readdirSync(dir, {recursive:true, withFileTypes:true})
    .filter(entry => entry.isFile())
    .map(entry => relative(dir,resolve(entry.parentPath,entry.name)).replaceAll('\\','/'))
    .filter(name => name !== 'sw.js' && !name.startsWith('.') && !/\.(txt|md|map)$/i.test(name))
    .sort();
  for (const name of paths) {
    hash.update(name).update('\0').update(readFileSync(resolve(dir,name)));
  }
  const id = hash.digest('hex').slice(0,20);
  const core = paths.filter(name => !modelFiles.includes(name));
  const source = template.replace('__BUILD_ID__', id)
    .replace('__BUILD_COMPLETE__',String(complete))
    .replace('__CORE_FILES__', () => JSON.stringify(core))
    .replace('__VOICE_FILES__', () => JSON.stringify(modelFiles));
  writeFileSync(resolve(dir,'sw.js'),source);
  return {id,core,voice:modelFiles};
}
