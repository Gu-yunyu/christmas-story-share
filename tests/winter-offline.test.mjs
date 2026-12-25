import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {bundledAsset,writeOffline,modelFiles} from '../scripts/winter-offline.mjs';
import {fileURLToPath} from 'node:url';
import config from '../vite.config.js';

const root=new URL('../',import.meta.url);
const text=path=>readFileSync(new URL(path,root),'utf8');
const sw=text('public/sw.js');
const manifest=JSON.parse(text('public/winter/voice/manifest.webmanifest'));
const coreKey='snow-night:/story/:core-test-build',voiceKey='snow-night:/story/:voice-test-build';

function harness({failUrl='',offline=false,complete=true}={}) {
  const scope='https://example.test/story/';
  const handlers=new Map(),store=new Map(),writes=[];
  class Cache {
    constructor(){this.entries=new Map()}
    async addAll(requests){
      for(const {url} of requests){
        if(url===failUrl)throw new Error('offline');
        this.entries.set(url,new Response('precached '+url));
      }
    }
    async keys(){return [...this.entries.keys()].map(url=>new Request(url))}
    async match(request){return this.entries.get(typeof request==='string'?request:request.url)?.clone()}
    async put(request,response){const url=typeof request==='string'?request:request.url;this.entries.set(url,response);writes.push(url)}
  }
  const self={
    registration:{scope},
    clients:{async matchAll(){return[]},async claim(){}},
    async skipWaiting(){},
    addEventListener(name,callback){handlers.set(name,callback)},
  };
  const context={
    self,caches:{
      async open(name){if(!store.has(name))store.set(name,new Cache());return store.get(name)},
      async keys(){return [...store.keys()]},
      async delete(name){return store.delete(name)},
    },
    fetch:async request=>{
      const url=typeof request==='string'?request:request.url;
      if(offline||url===failUrl)throw new Error('offline');
      return new Response('network '+url);
    },
    URL,Request,Response,Promise,Set,Error,
  };
  const source=sw.replace('__BUILD_ID__','test-build')
    .replace('__BUILD_COMPLETE__',String(complete))
    .replace('__CORE_FILES__',JSON.stringify(['index.html','assets/app.js','music/song.mp3']))
    .replace('__VOICE_FILES__',JSON.stringify(['winter/voice/runtime/main.wasm','winter/voice/runtime/main.data']));
  vm.runInNewContext(source,context);
  return {handlers,store,writes,self,scope};
}

test('build-time cache lists are explicit and offline JS stays on the same app origin',()=>{
  assert.match(sw,/const BUILD_ID='__BUILD_ID__'/);
  assert.match(sw,/const CORE_FILES=__CORE_FILES__/);
  assert.match(sw,/const BUILD_VOICE_FILES=__VOICE_FILES__/);
  assert.match(sw,/new URL\(path,scopeUrl\)/);
  assert.match(sw,/request\.method!=='GET'/);
  assert.match(sw,/new URL\(request\.url\)\.origin!==scopeUrl\.origin/);
  assert.match(sw,/request\.mode==='navigate'/);
  assert.match(sw,/caches\.delete\(key\)/);
  assert.match(sw,/event\.waitUntil/);
  assert.doesNotMatch(sw,/fetch\(['"]https?:/);
  assert.doesNotMatch(sw,/audio|microphone/i);
  assert.doesNotMatch(sw,/request\.arrayBuffer\(\).*put/s);
});

test('the voice model is an optional, separately prepared cache with observable progress',()=>{
  assert.match(sw,/PREPARE_VOICE/);
  assert.match(sw,/GET_VOICE_STATUS/);
  assert.match(sw,/VOICE_CACHE_STATUS/);
  assert.match(sw,/await cache\.addAll\(coreUrls/);
  assert.match(sw,/await cache\.put\(url,response\)/);
  assert.match(sw,/status\('loading'/);
  assert.match(sw,/status\('error'/);
  assert.match(sw,/missing\.length\?'missing':'ready'/);
  assert.match(sw,/listeners\.add/);
  assert.match(sw,/voiceUrls\.map/);
});

test('the installable shell and any-orientation return path stay inside GitHub Pages subpaths',()=>{
  // An explicit manifest id resolves from the origin root, even for nested
  // sites. Leave it unset so each project's start URL provides its identity.
  assert.equal(manifest.id,undefined);
  assert.equal(manifest.start_url,'../../');
  assert.equal(manifest.scope,'../../');
  assert.equal(manifest.display,'standalone');
  assert.equal(manifest.orientation,'any');
  assert.match(text('index.html'),/rel="manifest" href="\.\/winter\/voice\/manifest\.webmanifest"/);
  for(const size of [192,512]){
    const icon=manifest.icons.find(entry=>entry.sizes===size+'x'+size);
    const png=readFileSync(new URL('public/winter/voice/'+icon.src,root));
    assert.equal(png.readUInt32BE(16),size);
    assert.equal(png.readUInt32BE(20),size);
  }
  const icon=text('public/winter/voice/icon.svg');
  assert.match(icon,/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(icon,/viewBox="0 0 512 512"/);
  const repositoryManifestPath=new URL(manifest.start_url,'https://example.test/repo/winter/voice/manifest.webmanifest').pathname;
  assert.equal(repositoryManifestPath,'/repo/');
});

test('installation caches the app shell; voice remains missing until explicitly prepared',async()=>{
  const h=harness();let install;
  h.handlers.get('install')({waitUntil(promise){install=promise}});
  await install;
  const core=h.store.get(coreKey);
  assert.ok(core);
  assert.ok(await core.match(new URL('index.html',h.scope).href));
  assert.equal(h.store.has(voiceKey),false);
  let status;
  const calls=[];
  h.handlers.get('message')({data:{type:'GET_VOICE_STATUS'},source:{postMessage:m=>calls.push(m)},ports:[],
    waitUntil(p){p.catch(()=>{})}});
  await new Promise(resolve=>setImmediate(resolve));
  status=calls.at(-1);assert.equal(status.state,'missing');
  let prepare;
  h.handlers.get('message')({data:{type:'PREPARE_VOICE'},source:{postMessage:m=>calls.push(m)},ports:[],
    waitUntil(promise){prepare=promise}});
  await prepare;
  assert.equal(calls.at(-1).state,'ready');
  assert.equal(calls.at(-1).cached,5);
  assert.ok(calls.some(m=>m.state==='loading'));
  assert.ok(h.writes.every(url=>url.startsWith(h.scope+'winter/voice/runtime/')));
});

test('only same-origin GET requests can use the offline caches',async()=>{
  const h=harness();
  let install;h.handlers.get('install')({waitUntil(p){install=p}});await install;
  let prepared;h.handlers.get('message')({data:{type:'PREPARE_VOICE'},ports:[],waitUntil(p){prepared=p}});
  await prepared;
  const voice=new Request(new URL('winter/voice/runtime/main.data',h.scope));
  let response;
  h.handlers.get('fetch')({request:voice,respondWith(p){response=p}});
  assert.match(await (await response).text(),/network/);
  const cache=h.store.get(voiceKey);
  assert.ok(await cache.match(voice));
  let intercepted=false;
  h.handlers.get('fetch')({request:new Request(new URL('mic',h.scope),{method:'POST'}),
    respondWith(){intercepted=true}});
  h.handlers.get('fetch')({request:new Request('https://recorder.example.test/mic'),
    respondWith(){intercepted=true}});
  assert.equal(intercepted,false);
});

test('an offline deep link falls back to cached index and failed model caching stays explicit',async()=>{
  const indexUrl='https://example.test/story/index.html';
  const offline=harness({offline:true});
  let install;offline.handlers.get('install')({waitUntil(p){install=p}});await install;
  let caught;
  const navigation={url:'https://example.test/story/invitation?utm=offline',method:'GET',mode:'navigate'};
  offline.handlers.get('fetch')({request:navigation,respondWith(p){caught=p}});
  assert.match(await (await caught).text(),/index\.html/);
  const failed=harness({failUrl:'https://example.test/story/winter/voice/runtime/main.data'});
  let secondInstall;failed.handlers.get('install')({waitUntil(p){secondInstall=p}});await secondInstall;
  let errorMessages=[],prepare;
  failed.handlers.get('message')({data:{type:'PREPARE_VOICE'},ports:[],source:{postMessage:m=>errorMessages.push(m)},
    waitUntil(p){prepare=p}});
  await prepare;
  assert.equal(errorMessages.at(-1).state,'error');
  assert.equal(errorMessages.at(-1).cached,4);
  assert.ok(indexUrl.endsWith('/index.html'));
});

function dispatch(h,kind,event={}){
  let pending;
  h.handlers.get(kind)({...event,waitUntil(p){pending=p},respondWith(p){pending=p}});
  return pending;
}

async function query(h,type='GET_VOICE_STATUS'){
  const messages=[];
  await dispatch(h,'message',{data:{type},ports:[{postMessage:m=>messages.push(m)}]});
  return messages.at(-1);
}

test('a local review build missing configured media cannot claim offline readiness',async()=>{
  const h=harness({complete:false});
  await dispatch(h,'install');
  const result=await query(h,'PREPARE_VOICE');
  assert.equal(result.state,'error');
  assert.match(result.detail,/构建缺少素材/);
});

test('partial eviction is detected for both shell and model, and tabs share a single repair',async()=>{
  const h=harness();
  await dispatch(h,'install');
  const first=await Promise.all([query(h,'PREPARE_VOICE'),query(h,'PREPARE_VOICE')]);
  assert.deepEqual(first.map(result=>result.state),['ready','ready']);
  assert.equal(h.writes.length,2);
  h.store.get(coreKey).entries.delete(h.scope+'music/song.mp3');
  assert.equal((await query(h)).state,'missing');
  h.store.get(voiceKey).entries.delete(h.scope+'winter/voice/runtime/main.wasm');
  assert.equal((await query(h)).cached,3);
  assert.equal((await query(h,'PREPARE_VOICE')).state,'ready');
  assert.deepEqual(h.writes.slice(2),[h.scope+'music/song.mp3',h.scope+'winter/voice/runtime/main.wasm']);
});

test('activation only removes older builds owned by this Pages subdirectory',async()=>{
  const h=harness();
  await dispatch(h,'install');
  h.store.set('snow-night:/other/:voice-old',true);
  h.store.set('snow-night:/story/:voice-old',true);
  h.store.set('snow-night:/story/sub/:voice-old',true);
  await dispatch(h,'activate');
  assert.ok(h.store.has('snow-night:/other/:voice-old'));
  assert.ok(h.store.has('snow-night:/story/sub/:voice-old'));
  assert.ok(!h.store.has('snow-night:/story/:voice-old'));
  assert.ok(h.store.has(coreKey));
});

test('offline MP3 seeks support bounded, open, suffix and unsatisfiable byte ranges without truncation',async()=>{
  const h=harness({offline:true});
  await dispatch(h,'install');
  const url=h.scope+'music/song.mp3';
  const original='precached '+url;
  for(const [range,chunk] of [['bytes=0-1',original.slice(0,2)],['bytes=5-',original.slice(5)],
    ['bytes=-7',original.slice(-7)],['bytes=2-9999',original.slice(2)]]){
    const request=new Request(url,{headers:{Range:range}});
    const response=await dispatch(h,'fetch',{request});
    assert.equal(response.status,206);
    assert.equal(response.headers.get('content-length'),String(chunk.length));
    assert.ok(response.headers.get('content-range').endsWith('/'+original.length));
    assert.equal(await response.text(),chunk);
  }
  const bad=await dispatch(h,'fetch',{request:new Request(url,{headers:{Range:'bytes=9000-'}})});
  assert.equal(bad.status,416);
  assert.equal(bad.headers.get('content-range'),'bytes */'+original.length);
  const full=await dispatch(h,'fetch',{request:new Request(url)});
  assert.equal(full.status,200);
  assert.equal(await full.text(),original);
  assert.equal(h.writes.length,0);
});

test('production build inventory versions un-hashed media, dynamic chunks and separate local KWS files',()=>{
  const temp=fileURLToPath(new URL('.work/',root));
  mkdirSync(temp,{recursive:true});
  const dir=mkdtempSync(join(temp,'test-offline-'));
  try{
    for(const name of ['.nojekyll','index.html','assets/pinyin.js','music/song.mp3','冬夜/回忆.webp',...modelFiles]){
      mkdirSync(join(dir,name,'..'),{recursive:true});
      writeFileSync(join(dir,name),'content');
    }
    const first=writeOffline(dir);
    assert.deepEqual(first.core,['assets/pinyin.js','index.html','music/song.mp3','冬夜/回忆.webp']);
    assert.deepEqual(first.voice,modelFiles);
    assert.doesNotMatch(readFileSync(join(dir,'sw.js'),'utf8'),/__[A-Z_]+__/);
    assert.equal(first.id,writeOffline(dir).id);
    writeFileSync(join(dir,'music/song.mp3'),'changed');
    const second=writeOffline(dir);
    assert.notEqual(first.id,second.id);
    writeFileSync(join(dir,modelFiles[2]),'changed');
    assert.notEqual(second.id,writeOffline(dir).id);
    assert.ok(!bundledAsset('winter/voice/test_wavs/example.wav'));
    assert.ok(!bundledAsset('winter/voice/runtime/secret.txt'));
    assert.ok(!bundledAsset('winter/voice/runtime/backups',true));
    assert.ok(bundledAsset('winter/voice/runtime/NOTICES.txt'));
    assert.ok(bundledAsset('winter/voice/runtime',true));
    assert.ok(bundledAsset('winter/voice/capture.js'));
    assert.ok(bundledAsset('winter/voice/kws-worker.js'));
  assert.ok(bundledAsset('mediapipe/hand_landmarker.task'));
  assert.ok(bundledAsset('mediapipe/wasm/vision_wasm_internal.wasm'));
  }finally{
    assert.ok(dir.startsWith(join(temp,'test-offline-')));
    rmSync(dir,{recursive:true});
  }
});

test('version one Pages publishing requires explicit project, branch, revision and public material approval',()=>{
  const workflow=text('.github/workflows/deploy.yml');
  assert.match(workflow,/workflow_dispatch:/);
  assert.doesNotMatch(workflow,/\b(push|pull_request|schedule|workflow_run):/);
  assert.match(workflow,/github\.ref == 'refs\/heads\/feature\/romantic'/);
  assert.match(workflow,/github\.repository != 'zwxll\/galaxy-christmas-tree'/);
  assert.match(workflow,/github\.repository == vars\.WINTER_V1_REPOSITORY/);
  assert.match(workflow,/github\.sha == inputs\.reviewed_commit/);
  assert.match(workflow,/&&\s+inputs\.public_assets_confirmed/);
  assert.match(workflow,/WINTER_PAGES: '1'/);
  assert.match(workflow,/deploy:\s+needs: build/);
  assert.match(workflow,/path: dist/);
});

test('Pages builds reject absent story media and ignore neighboring files outside the allowlist',()=>{
  const temp=fileURLToPath(new URL('.work/',root));
  mkdirSync(temp,{recursive:true});
  const dir=mkdtempSync(join(temp,'test-pages-'));
  const old=process.cwd(),publishing=process.env.WINTER_PAGES;
  try{
    process.chdir(dir);
    for(const folder of ['public/winter/voice/runtime','public/valley','public/fonts','public/memories']){
      mkdirSync(folder,{recursive:true});
    }
    for(const name of ['.nojekyll','valley/alps.webp','winter/sky.webp','winter/personal.jpg',
      'winter/voice/runtime/NOTICES.txt','winter/voice/runtime/secret.txt']){
      writeFileSync(join('public',name),'fixture');
    }
    process.env.WINTER_PAGES='1';
    const plugin=config.plugins.find(plugin=>plugin.name==='winter-assets');
    assert.throws(()=>plugin.writeBundle({dir:join(dir,'site')}),/未找到本地素材/);
    assert.equal(readFileSync(join('site','winter','sky.webp'),'utf8'),'fixture');
    assert.throws(()=>readFileSync(join('site','winter','personal.jpg')),{code:'ENOENT'});
    assert.equal(readFileSync(join('site','winter','voice','runtime','NOTICES.txt'),'utf8'),'fixture');
    assert.throws(()=>readFileSync(join('site','winter','voice','runtime','secret.txt')),{code:'ENOENT'});
  }finally{
    process.chdir(old);
    if(publishing===undefined)delete process.env.WINTER_PAGES;
    else process.env.WINTER_PAGES=publishing;
    assert.ok(dir.startsWith(join(temp,'test-pages-')));
    rmSync(dir,{recursive:true});
  }
});
