import {chromium} from 'playwright-core';
import {readFileSync, readdirSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {keywordTable} from '../src/winter/voice/keywords.js';
import {voiceTriggers} from '../src/winter/settingsModel.js';

const modelDir = process.env.KWS_MODEL || join('.work/voice-build/src/model',
  'sherpa-onnx-kws-zipformer-wenetspeech-3.3M-2024-01-01-mobile');
const samplesDir = join(modelDir, 'test_wavs');
const samples = readdirSync(samplesDir).filter(x => x.endsWith('.wav')).sort()
  .map(x => readFileSync(join(samplesDir, x)).toString('base64'));
const phrases = ['keywords.txt','test_wavs/test_keywords.txt'].flatMap(file =>
  readFileSync(join(modelDir,file),'utf8').trim().split(/\r?\n/).map(line => line.split('@').at(-1).trim()));
const table = list => keywordTable(list.map(phrase => ({phrase}))).keywords;
const site = process.env.PREVIEW || 'http://127.0.0.1:5174/';
assert.ok(['localhost','127.0.0.1'].includes(new URL(site).hostname),'仅在本机使用模型测试样本');
const browser = await chromium.launch({channel:'chrome',headless:true});
try {
  const context = await browser.newContext({isMobile:true,hasTouch:true,viewport:{width:390,height:844}});
  const page = await context.newPage();
  page.on('console',m => console.log(m.text()));
  page.on('pageerror',e => console.error(e.message));
  await page.route(site, route => route.fulfill({contentType:'text/html',body:'<!doctype html><title>Local KWS</title>'}));
  await page.goto(site);
  const result = await page.evaluate(async ({samples,positive,negative,checkSong}) => {
    const worker = new Worker('./winter/voice/kws-worker.js');
    function wait(type) {
      return new Promise((resolve,reject) => {
        const timer = setTimeout(() => reject(new Error('KWS timeout '+type)),20000);
        worker.onerror = e => reject(new Error(e.message));
        worker.onmessage = ({data}) => {
          clearTimeout(timer);
          if (data.type !== type) reject(new Error('KWS '+data.type+' while waiting for '+type));
          else resolve(data);
        };
      });
    }
    await wait('loaded');
    const dec = new OfflineAudioContext(1,1,16000);
    const buffers = await Promise.all(samples.map(wav => dec.decodeAudioData(
      Uint8Array.from(atob(wav), c => c.charCodeAt(0)).buffer)));
    async function run(keywords, audio=buffers) {
      worker.postMessage({type:'configure', keywords});
      await wait('ready');
      const hits = [], start = performance.now();
      let id=0;
      for (const wav of audio) {
        ++id;
        const result = wait('result');
        worker.postMessage({type:'start', id, rate:wav.sampleRate});
        const pcm = wav.getChannelData(0);
        for (let i=0; i<pcm.length; i+=800) {
          const samples = pcm.slice(i,i+800);
          worker.postMessage({type:'samples', id, samples},[samples.buffer]);
        }
        worker.postMessage({type:'finish', id});
        hits.push((await result).index);
      }
      return {hits,ms:Math.round(performance.now()-start)};
    }
    const matched = await run(positive);
    const unrelated = await run(negative);
    let music;
    if(checkSong){
      // Analyse only the owner's local track. No playback, encoding or upload.
      const response=await fetch('./music/left-turn.mp3',{redirect:'error'});
      if(!response.ok)throw new Error('需要已授权的本机背景音乐');
      const track=await dec.decodeAudioData(await response.arrayBuffer());
      const slices=[];
      for(let start=0;start<track.length;start+=8*track.sampleRate){
        const pcm=track.getChannelData(0).slice(start,start+8*track.sampleRate);
        for(let i=0;i<pcm.length;i++)pcm[i]*=.12;
        slices.push({sampleRate:track.sampleRate,getChannelData:()=>pcm});
      }
      music=await run(negative,slices);
    }
    worker.terminate();
    return {matched,unrelated,music};
  }, {samples,positive:table(phrases),negative:keywordTable(voiceTriggers()).keywords,
    checkSong:process.argv.includes('--check-local-song')});
  console.log(result, result.matched.hits.map(i => phrases[i] || '—'));
  // The upstream Chinese tests use 3.wav onwards. Assert the actual first
  // keyword for each recording, not just any positive classification.
  assert.deepEqual(result.matched.hits.slice(3).map(i => phrases[i]),
    ['文森特卡索','蒋友伯','周望军','朱丽楠']);
  assert.ok(result.unrelated.hits.every(i=>i===-1));
  if(result.music)assert.ok(result.music.hits.every(i=>i===-1));
} finally {
  await browser.close();
}
