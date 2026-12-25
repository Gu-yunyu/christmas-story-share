// Production bundle on a GitHub Pages-style subpath, with no network server
// available for the second tab. Uses a temporary Chromium profile only.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { build, preview } from 'vite';
import { modelFiles } from './winter-offline.mjs';
import { story } from '../src/winter/story.js';

const outDir='.work/offline-dist';
const base='/snow-v1/';
const port=Number(process.env.WINTER_OFFLINE_PORT||5193);
const site='http://127.0.0.1:'+port+base;
const serve=()=>preview({base,build:{outDir},preview:{host:'127.0.0.1',port,strictPort:true}});
const errors=[];

await build({build:{outDir}});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--deny-permission-prompts','--mute-audio']});
let server;
try{
  server=await serve();
  const context=await browser.newContext({
    viewport:{width:844,height:390},isMobile:true,hasTouch:true,deviceScaleFactor:1,permissions:[],
  });
  await context.addInitScript(()=>Object.defineProperty(navigator,'deviceMemory',{value:4}));
  async function ready(page){
    await page.waitForFunction(()=>[...document.querySelectorAll('.gift-settings-voice-status')]
      .map(el=>el.textContent).join(' ').match(/模型已载入.*离线就绪/)!==null,null,{timeout:60000});
    const inventory=await page.evaluate(async()=>{
      const registration=await navigator.serviceWorker.ready;
      const names=(await caches.keys()).filter(key=>key.startsWith('snow-night:'+new URL(registration.scope).pathname+':'));
      const entries=await Promise.all(names.map(async key=>(await (await caches.open(key)).keys()).map(item=>item.url)));
      return {scope:registration.scope,files:entries.flat()};
    });
    assert.equal(inventory.scope,site);
    for(const file of ['index.html','winter/voice/capture.js','winter/voice/kws-worker.js',story.music,...modelFiles]){
      assert.ok(inventory.files.includes(new URL(file,site).href),file);
    }
    assert.ok(inventory.files.some(url=>url.includes('/assets/keywords-')));
    return inventory.files.length;
  }

  async function open(){
    const page=await context.newPage();
    page.on('pageerror',e=>errors.push(e.message));
    page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())});
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
    const response=await page.goto(site+'?review=offline');
    await page.waitForSelector('#begin:enabled');
    await page.click('#settings');
    const count=await ready(page);
    await page.click('.gift-settings-close');
    console.log('Story and recognizer ready:',count,'cached files;',response.fromServiceWorker()?'SW':'network');
    return {page,fromWorker:response.fromServiceWorker(),count};
  }
  const first=await open();
  assert.equal(first.fromWorker,false);
  await first.page.close();
  await context.setOffline(true);
  await server.close();
  server=null;

  const {page,fromWorker,count}=await open();
  assert.equal(fromWorker,true);
  assert.equal(count,first.count);
  const bytes=await page.evaluate(async music=>{
    const response=await fetch(music,{headers:{Range:'bytes=33-199'}});
    return {status:response.status,range:response.headers.get('content-range'),size:(await response.arrayBuffer()).byteLength};
  },story.music);
  assert.equal(bytes.status,206);
  assert.equal(bytes.size,167);
  assert.match(bytes.range,/^bytes 33-199\/\d+$/);

  await page.click('#begin');
  await page.evaluate(()=>{document.getElementById('song').currentTime=179});
  const star=page.locator('#voice-star');
  await star.waitFor({state:'visible'});
  assert.ok(await page.evaluate(()=>song.currentTime>178&&!song.paused&&!song.error));
  const box=await star.boundingBox();
  const cdp=await context.newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{
    x:box.x+box.width/2,y:box.y+box.height/2,
  }]});
  await page.waitForSelector('#voice-night:visible',{timeout:6000});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await page.waitForSelector('#voice-night[data-state=choose]');
  assert.match(await page.locator('.voice-hint').textContent(),/麦克风权限/);
  await page.tap('.voice-choices [data-effect=fireworks]');
  await page.waitForSelector('#voice-night[data-effect=fireworks]');
  await star.waitFor({state:'visible',timeout:20000});
  assert.ok(await page.locator('#replay').isVisible());
  console.log('Offline seek, two-second touch, denied permission, fireworks and return passed.');

  await page.evaluate(async()=>{
    const scope=new URL((await navigator.serviceWorker.ready).scope).pathname;
    for(const key of await caches.keys()){
      if(key.startsWith('snow-night:'+scope+':'))await caches.delete(key);
    }
  });
  await page.click('#settings');
  await page.locator('.gift-settings-voice-status').filter({hasText:'离线资源不完整'}).waitFor({state:'attached'});
  server=await serve();
  await context.setOffline(false);
  assert.equal(await ready(page),first.count);
  console.log('Cache eviction detected. Complete cache rebuilt after reconnect.');
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
  await server?.close();
}
