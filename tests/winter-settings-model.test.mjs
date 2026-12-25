import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultSettings, normalizeSettings, normalizeVoice, voiceTriggers, selectPhotos, albumPlan, exportSettings, importSettings } from '../src/winter/settingsModel.js';
import { loadSettings, saveSettings, clearSettings } from '../src/winter/settingsStore.js';

const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jz1kAAAAASUVORK5CYII=';
const photo=(i,uses={album:true,portrait:false,tree:false})=>({id:'photo-'+i,name:'照片 '+i,src:png,caption:'配文 '+i,uses});

test('默认设置沿用署名与原故事文字，不引入音乐和星座设置',()=>{
  const value=defaultSettings({signature:'稷',wish:'一起看雪'});
  assert.equal(value.copy.signature,'稷');
  assert.equal(value.copy.wish,'一起看雪');
  assert.equal(value.copy.openingTitle,'To Someone Special');
  assert.equal(value.tone,'pink');
  assert.deepEqual(value.photos,[]);
  assert.equal(value.voice.enabled,false);
  assert.equal(value.voice.gesturesEnabled,false);
  assert.equal(value.dialogues.enabled,false);
  assert.equal(value.copy.invitation,'有一场雪，想和你看。');
  assert.equal(value.music,undefined);
  assert.equal(value.constellations,undefined);
});

test('照片可用于多个场景，水晶球独立于相册数量和排序',()=>{
  const input=defaultSettings();
  input.photos=[photo(1,{portrait:true,tree:true,album:false}),photo(2,{portrait:false,tree:true,album:true}),photo(3)];
  const value=normalizeSettings(input),selection=selectPhotos(value);
  assert.equal(selection.portrait.id,'photo-1');
  assert.deepEqual(selection.tree.map(p=>p.id),['photo-1','photo-2']);
  assert.deepEqual(selection.album.map(p=>p.id),['photo-2','photo-3']);
  assert.equal(selection.album[0].caption,'配文 2');
  assert.deepEqual(value.photos[0].crop,{x:.5,y:.5,zoom:1,aspect:4/3});
});

test('照片库允许超过24张，用途上限会明确报错',()=>{
  const input=defaultSettings();
  input.photos=Array.from({length:30},(_,i)=>photo(i,{portrait:i===0,tree:i<6,album:i<24}));
  assert.equal(normalizeSettings(input).photos.length,30);
  assert.equal(selectPhotos(input).album.length,24);
  input.photos[24].uses.album=true;
  assert.throws(()=>normalizeSettings(input),/最多选择24张/);
  input.photos[24].uses.album=false;input.photos[6].uses.tree=true;
  assert.throws(()=>normalizeSettings(input),/最多选择六张/);
  input.photos[6].uses.tree=false;input.photos[1].uses.portrait=true;
  assert.throws(()=>normalizeSettings(input),/只能选择一张/);
});

test('自适应相册按数量切换，双张模式仍保持原照片顺序',()=>{
  for(const [count,mode,size] of [[0,'empty',1],[1,'intimate',1],[3,'intimate',1],[4,'large',1],[6,'large',1],
    [7,'classic',1],[12,'classic',1],[13,'quick',1],[18,'quick',1],[19,'paired',2],[24,'paired',2]]){
    const plan=albumPlan(count);
    assert.equal(plan.mode,mode);assert.equal(plan.groupSize,size);
    assert.deepEqual(plan.groups.flat(),Array.from({length:count},(_,i)=>i));
    if(count>18){
      assert.equal(plan.groups.length,18);
      assert.equal(plan.groups.filter(g=>g.length===2).length,count-18);
    }
  }
  assert.throws(()=>albumPlan(25),/0至24张/);
});

test('配置导入导出完整保留图片、裁剪、独立配文和多重用途',()=>{
  const value=defaultSettings();value.tone='ice';
  value.photos=[{...photo(1,{portrait:true,tree:true,album:true}),original:png,crop:{x:.27,y:.8,zoom:2,aspect:1}}];
  value.copy.wish='<script>alert(1)</script>';
  const normalized=normalizeSettings(value);
  assert.deepEqual(importSettings(exportSettings(value)),normalized);
  assert.equal(normalized.copy.wish,value.copy.wish);
  assert.notEqual(normalized.photos[0],value.photos[0]);
});

test('导入拒绝损坏、远程链接、伪装图片、重复编号和不合法数值',()=>{
  const good=defaultSettings();good.photos=[photo(1)];
  const check=(change,pattern)=>{
    const value=structuredClone(good);change(value);
    assert.throws(()=>importSettings(JSON.stringify(value)),pattern);
  };
  assert.throws(()=>importSettings('{'),/无法读取/);
  check(v=>v.version=9,/版本/);
  check(v=>v.tone='green',/色调/);
  check(v=>v.photos[0].src='https://example.com/photo.jpg',/只支持/);
  check(v=>v.photos[0].src='data:image/svg+xml;base64,PHN2Zz4=',/只支持/);
  check(v=>v.photos[0].src='data:image/png;base64,PHNjcmlwdD4=',/不符/);
  check(v=>v.photos.push(v.photos[0]),/重复/);
  check(v=>v.photos[0].crop={x:-.1},/裁剪/);
  check(v=>v.photos[0].uses.album='false',/开启或关闭/);
  const polluted=JSON.parse('{"version":1,"copy":{},"photos":[],"__proto__":{"polluted":true}}');
  const clean=normalizeSettings(polluted);
  assert.equal(Object.prototype.polluted,undefined);
  assert.equal(Object.hasOwn(clean,'__proto__'),false);
});

test('本地存储备选路径可保存、读取、清空，配额失败不会覆盖旧值',async()=>{
  const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const memory=new Map();let reject=false;
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>memory.get(key)??null,
    setItem:(key,value)=>{if(reject)throw Object.assign(new Error('full'),{name:'QuotaExceededError'});memory.set(key,value)},
    removeItem:key=>memory.delete(key),
  }});
  try {
    assert.equal((await loadSettings()).tone,'pink');
    const value=defaultSettings();value.tone='violet';value.photos=[photo(1)];
    await saveSettings(value);assert.equal((await loadSettings()).tone,'violet');
    reject=true;await assert.rejects(saveSettings(defaultSettings()),/空间不足/);
    assert.equal((await loadSettings()).tone,'violet');
    await clearSettings();assert.equal((await loadSettings()).tone,'pink');
  } finally {
    if(old)Object.defineProperty(globalThis,'localStorage',old);else delete globalThis.localStorage;
  }
});

test('IndexedDB 请求成功后仍等待事务提交，配额回滚保留旧配置',async()=>{
  const previous=Object.getOwnPropertyDescriptor(globalThis,'indexedDB');
  let committed,failCommit=false,closed=0;
  const database={
    close(){closed++},
    transaction(){
      const tx={error:null};
      tx.objectStore=()=>({
        get:()=>request('get'),
        put:value=>request('put',value),
        delete:()=>request('delete'),
      });
      function request(kind,value){
        const request={};
        queueMicrotask(()=>{
          request.result=kind==='get'?committed:undefined;
          request.onsuccess?.();
          queueMicrotask(()=>{
            if(failCommit && kind==='put'){
              tx.error=Object.assign(new Error('quota'),{name:'QuotaExceededError'});
              tx.onabort?.();
            }else{
              if(kind==='put')committed=structuredClone(value);
              if(kind==='delete')committed=undefined;
              tx.oncomplete?.();
            }
          });
        });
        return request;
      }
      return tx;
    },
  };
  Object.defineProperty(globalThis,'indexedDB',{configurable:true,value:{
    open(){const req={result:database};queueMicrotask(()=>req.onsuccess?.());return req},
  }});
  try{
    const saved=defaultSettings();saved.tone='champagne';saved.photos=[photo(1)];
    await saveSettings(saved);
    assert.equal((await loadSettings()).tone,'champagne');
    failCommit=true;
    await assert.rejects(saveSettings(defaultSettings()),/空间不足/);
    assert.equal((await loadSettings()).tone,'champagne');
    assert.equal((await loadSettings()).photos[0].caption,'配文 1');
    await clearSettings();
    assert.deepEqual(await loadSettings(),defaultSettings());
    assert.ok(closed>=6);
  }finally{
    if(previous)Object.defineProperty(globalThis,'indexedDB',previous);else delete globalThis.indexedDB;
  }
});

test('导入验证不改变原数据，空文案和裁剪边界可完整往返',()=>{
  const input=defaultSettings();input.copy.signature='';input.copy.secret='';
  input.photos=[{...photo(1,{portrait:false,tree:false,album:false}),caption:'第一行\n第二行 🌨️',crop:{x:0,y:1,zoom:8,aspect:.2}}];
  const snapshot=structuredClone(input);
  const result=importSettings(exportSettings(input));
  assert.deepEqual(input,snapshot);
  assert.deepEqual(result,normalizeSettings(snapshot));
  const bad=JSON.stringify({...input,photos:[{...input.photos[0],crop:{x:1e400}}]});
  assert.throws(()=>importSettings(bad),/裁剪/);
  assert.deepEqual(input,snapshot);
});

test('旧版配置和旧备份自动获得默认语音彩蛋且保留原结尾文案',()=>{
  const old={version:1,tone:'pink',copy:{...defaultSettings().copy},photos:[]};
  const normalized=normalizeSettings(old);
  assert.deepEqual(normalized.voice,defaultSettings().voice);
  assert.deepEqual(importSettings(JSON.stringify(old)).voice,defaultSettings().voice);
  assert.equal(normalized.copy.signature,'稷');
  assert.equal(normalized.copy.secret,'有些话只说给你听。你是我藏在雪里的星光。');
});

test('默认四条中文暗号对应预设效果，本地开关可整体停用',()=>{
  const value=defaultSettings();
  assert.deepEqual(voiceTriggers(value.voice),[]);
  value.voice.enabled=true;
  assert.deepEqual(voiceTriggers(value.voice).map(({phrase,effect})=>[phrase,effect]),[
    ['圣诞快乐','fireworks'],['我爱你','love'],['下雪吧','snow'],['让我看看星星','stars'],
  ]);
  value.voice.enabled=false;
  assert.deepEqual(voiceTriggers(value.voice),[]);
});

test('专属名字与私人暗号按配置启用，信件未填写前不会触发',()=>{
  const voice=defaultSettings().voice;
  voice.enabled=true;
  voice.name='阿念';voice.secret='只属于我们的星河';
  assert.deepEqual(voiceTriggers(voice).map(cue=>cue.id),['christmas','love','snow','stars','name']);
  voice.letter='冬天里，我想和你一起看一场雪。';
  assert.deepEqual(voiceTriggers(voice).slice(-2).map(({id,phrase,effect,source})=>({id,phrase,effect,source})),[
    {id:'name',phrase:'阿念',effect:'portrait',source:'name'},
    {id:'secret',phrase:'只属于我们的星河',effect:'letter',source:'secret'},
  ]);
  assert.throws(()=>normalizeVoice({...voice,listenSeconds:13}),/范围/);
});

test('语音暗号最多12条、单条2至32字且重复或不支持的效果会报错',()=>{
  const base=defaultSettings();
  for(const change of [
    v=>v.cues[1].phrase=v.cues[0].phrase,
    v=>v.cues[0].effect='remote-script',
    v=>v.cues[0].phrase='a',
    v=>v.cues.push(...Array.from({length:9},(_,i)=>({id:'x'+i,phrase:'新暗号'+i,effect:'snow',enabled:true}))),
    v=>v.cues.splice(0,1),
    v=>v.listenSeconds=3,
  ]){
    const next=structuredClone(base.voice);change(next);
    assert.throws(()=>normalizeVoice(next));
  }
  const next=structuredClone(base.voice);next.name='圣诞快乐';
  assert.throws(()=>normalizeVoice(next),/重复/);
});

test('语音配置随JSON配置往返且尊重文本上限',()=>{
  const value=defaultSettings();value.voice.listenSeconds=11;
  value.voice.name='阿念';value.voice.secret='雪里星光';value.voice.letter='我有一封信。';
  value.voice.cues[0].enabled=false;
  value.voice.cues.push({id:'custom-one',phrase:'开启星河',effect:'love',enabled:true});
  assert.deepEqual(importSettings(exportSettings(value)).voice,normalizeVoice(value.voice));
  value.voice.name='暗号'.repeat(40);
  assert.throws(()=>normalizeVoice(value.voice),/64个字/);
});

test('多行信件原样保存，缺少配置或合照时不能从别名绕过',()=>{
  const settings=defaultSettings(), voice=settings.voice;
  voice.enabled=true;
  voice.cues[0].effect='letter';
  voice.cues[1].effect='portrait';
  voice.letter='给你\n\n愿星星一直亮着。';
  assert.equal(importSettings(exportSettings(settings)).voice.letter,voice.letter);
  assert.deepEqual(voiceTriggers(voice).map(item=>item.id),['snow','stars']);
  voice.name='星辰';voice.secret='只属于你';
  assert.deepEqual(voiceTriggers(voice,{hasPortrait:false}).map(item=>item.id),['christmas','snow','stars','secret']);
  assert.equal(voiceTriggers(voice).length,6);
});
