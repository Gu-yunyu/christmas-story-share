import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { defaultSettings, voiceTriggers } from '../src/winter/settingsModel.js';
import { keywordTable, encodePhrase } from '../src/winter/voice/keywords.js';
import { createRecognizer } from '../src/winter/voice/recognizer.js';

test('默认暗号符合中文 mobile 模型的带调词表，包含零声母、轻声和双字母声母',()=>{
  const settings=defaultSettings();settings.voice.enabled=true;
  assert.deepEqual(keywordTable(voiceTriggers(settings.voice)),{
    skipped:0,keywords:[
      'sh èng d àn k uài l è @cue0',
      'w ǒ ài n ǐ @cue1',
      'x ià x uě b a @cue2',
      'r àng w ǒ k àn k àn x īng x īng @cue3',
    ].join('\n'),
  });
  assert.equal(encodePhrase('小爱同学'),'x iǎo ài t óng x ué');
  assert.equal(encodePhrase('女儿'),'n ǚ ér');
  assert.equal(encodePhrase('重庆'),'ch óng q ìng');
});

test('同音和非法输入不污染其他暗号，也不把明文交给 Worker',()=>{
  assert.deepEqual(keywordTable(['星辰','星尘','@cue0\n:1.0','下雪吧！'].map(phrase=>({phrase}))),{
    skipped:2,keywords:'x īng ch én @cue0\nx ià x uě b a @cue3',
  });
});

test('运行时是可编译的 WASM，模型文件完整且没有演示录音代码',()=>{
  const runtime=name=>readFileSync(new URL('../public/winter/voice/runtime/'+name,import.meta.url));
  assert.ok(WebAssembly.validate(runtime('sherpa-onnx-wasm-kws-main.wasm')));
  assert.equal(runtime('sherpa-onnx-wasm-kws-main.data').byteLength,4734823);
  for(const file of ['kws-worker.js','capture.js']){
    const code=readFileSync(new URL('../public/winter/voice/'+file,import.meta.url),'utf8');
    assert.doesNotMatch(code,/MediaRecorder|WebSocket|indexedDB|fetch\(|SpeechRecognition|XMLHttpRequest/);
  }
});

test('总开关关闭时不创建识别线程，设备不支持麦克风时可回退',async()=>{
  const engine=createRecognizer({volume:.64,muted:false});
  engine.configure([]);
  await engine.prepare();
  assert.equal(engine.status.state,'missing');
  const settings=defaultSettings();settings.voice.enabled=true;
  engine.configure(voiceTriggers(settings.voice));
  let reason;
  await engine.listen({onEnd:value=>reason=value,seconds:8});
  assert.equal(reason,'unsupported');
  engine.dispose();
});
