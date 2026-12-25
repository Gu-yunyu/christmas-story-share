import { defineConfig } from 'vite';
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { bundledAsset, staticFiles, writeOffline } from './scripts/winter-offline.mjs';
import { readFixedShareSnapshot } from './src/winter/fixedShare.js';

// Ship just this experience. The legacy editor's hand tracking models, SFX
// and unselected private photographs stay out of the static bundle.
import { story } from './src/winter/story.js';

const snapshotSource=process.env.WINTER_SNAPSHOT_FILE;
let fixedShare=null;
if(snapshotSource){
  const file=resolve(snapshotSource);
  if(!existsSync(file))throw new Error('找不到固定分享快照 '+file);
  try{fixedShare=JSON.parse(readFileSync(file,'utf8'))}
  catch(error){throw new Error('固定分享快照不是有效 JSON。',{cause:error})}
  readFixedShareSnapshot(fixedShare);
}

export default defineConfig({
  base: './',
  define: { __WINTER_FIXED_SHARE_ENABLED__: JSON.stringify(!!fixedShare) },
  server: { host: '127.0.0.1', port: 5174, strictPort: true },
  build: {
    copyPublicDir: false,
    rollupOptions: { output: { manualChunks: { three: ['three'] } } },
  },
  plugins: [{
    name: 'winter-assets',
    apply: 'build',
    writeBundle({ dir }) {
      const files = ['fonts','memories','valley/alps.webp','winter','.nojekyll'];
      if(existsSync(resolve('public','mediapipe')))files.push('mediapipe');
      const publishing = process.env.WINTER_PAGES === '1';
      let complete=true;
      const missing=message=>{
        if (publishing) throw new Error(message);
        complete=false;
        this.warn(message);
      };
      if (!story.music) missing('未指定本地音乐');
      mkdirSync(dir, {recursive:true});
      for (const file of files) {
        cpSync(resolve('public',file),resolve(dir,file),{recursive:true,filter(source) {
          const path=relative('public',source).replaceAll('\\','/');
          const stat=lstatSync(source);
          if(stat.isSymbolicLink())return false;
          return files.includes(path) || bundledAsset(path,stat.isDirectory());
        }});
      }
      for (const file of new Set([story.music, story.portrait, ...story.photos])) {
        if (!file) continue;
        if (/^(?:https?:|data:)/.test(file)) {
          missing('离线体验需要本地音乐和照片');
          continue;
        }
        const name = file.replace(/^\.?\//, '');
        if (name.includes('..') || /[:\\?#]/.test(name) || name.startsWith('/')) {
          throw new Error('请使用 public 目录内的相对路径 ' + file);
        }
        const source = resolve('public',name);
        if (!existsSync(source)) {
          missing('未找到本地素材 ' + name);
          continue;
        }
        if (!lstatSync(source).isFile()) throw new Error('请选择单个本地素材文件 ' + name);
        cpSync(source,resolve(dir,name));
      }
      if(fixedShare){
        const snapshot=resolve(dir,'winter','fixed-share.json');
        mkdirSync(resolve(dir,'winter'),{recursive:true});
        writeFileSync(snapshot,JSON.stringify(fixedShare));
      }
      for (const name of staticFiles) {
        if (!existsSync(resolve(dir,name))) missing('未找到 ' + name + '，部分功能不可用');
      }
      writeOffline(dir,complete);
    },
  }],
});
