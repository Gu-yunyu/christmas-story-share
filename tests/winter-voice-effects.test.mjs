import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three';
import { score, cues } from '../src/winter/score.js';
import { lensAt, setCamera } from '../src/winter/camera.js';
import { projectChart, skyDirections } from '../src/winter/returnPath.js';
import { VOICE_EFFECTS } from '../src/winter/settingsModel.js';
import { applyVoiceShot, voiceDurations } from '../src/winter/voice/effects.js';

const ratios=[16/9,390/844,844/390,.32];
const sample=(effect,elapsed,aspect=16/9,calm=false)=>{
  const s={...score(cues.end,12),secret:2,voiceEffect:{effect,elapsed,duration:voiceDurations[effect]}};
  const lens=lensAt(cues.end,aspect,calm);
  applyVoiceShot(s,lens,aspect,calm);
  return {s,lens};
};

test('彩蛋仅在结尾生效，开始和退出时保留音乐进度、照片和星座选择',()=>{
  assert.deepEqual(Object.keys(voiceDurations).sort(),[...VOICE_EFFECTS].sort());
  for(const effect of VOICE_EFFECTS){
    const duration=voiceDurations[effect];
    for(const [t,elapsed] of [[cues.glass,3],[cues.fuse,3],[cues.end,0],[cues.end,duration],[cues.end,duration+1]]){
      const s={...score(t,7),secret:1,voiceEffect:{effect,elapsed,duration}};
      const lens=lensAt(t,16/9);
      const before=structuredClone({s,lens});
      applyVoiceShot(s,lens,16/9);
      assert.deepEqual({s,lens},before);
    }
    const {s}=sample(effect,duration/2);
    assert.equal(s.t,cues.end);
    assert.equal(s.secret,2);
    assert.equal(s.memory,0);
    assert.equal(s.relight,1);
    assert.equal(s.text,['portrait','stars','letter'].includes(effect)?0:1);
  }
});

test('重新点亮两星座，抬升和返回过程均不裁切星座图',()=>{
  assert.equal(sample('stars',1.8).s.wake,0);
  assert.equal(sample('stars',5).s.wake,1);
  assert.ok(sample('stars',5).s.starFlare>.95);
  for(const aspect of ratios){
    const chart=skyDirections(aspect),camera=new PerspectiveCamera();
    for(let t=0;t<=voiceDurations.stars;t+=.1){
      const {lens}=sample('stars',t,aspect);
      setCamera(camera,lens,aspect);
      for(const box of projectChart(chart,camera,aspect,1)){
        assert.ok(box && box.x>box.width/2 && box.x+box.width/2<aspect);
        assert.ok(box.y>box.height/2 && box.y+box.height/2<1);
      }
    }
  }
});

test('水晶球特写使用短边的 78%，只在对焦后显现，返回路径可复现',()=>{
  for(const aspect of ratios){
    const {s,lens}=sample('portrait',5.5,aspect);
    const camera=new PerspectiveCamera();
    setCamera(camera,lens,aspect);
    const point=new Vector3(0,4.2,1.96).project(camera);
    assert.ok(Math.hypot(point.x,point.y)<1e-7);
    const halfAngle=Math.asin(.39/(lens.z-1.96));
    const fill=Math.tan(halfAngle)/(Math.tan(lens.fov*Math.PI/360)*Math.min(1,aspect));
    assert.ok(Math.abs(fill-.78)<1e-8);
    assert.equal(s.portraitReveal,1);
    assert.equal(lens.macro,1);
    assert.equal(sample('portrait',1,aspect).s.portraitReveal,0);
    assert.deepEqual(sample('portrait',2,aspect).lens,sample('portrait',9,aspect).lens);
    assert.deepEqual(sample('portrait',1,aspect,true).lens,sample('portrait',5,aspect,true).lens);
  }
});

test('雪花密度渐增后恢复，减少动态时降低雪量，其他效果不改变雪量',()=>{
  const snow=t=>sample('snow',t).s.extraSnow;
  assert.ok(0<snow(.5) && snow(.5)<snow(2) && snow(2)<snow(4));
  assert.equal(snow(4),1);
  assert.ok(snow(4)>snow(8) && snow(8)>snow(8.9));
  assert.ok(sample('snow',4,16/9,true).s.extraSnow<1);
  assert.equal(sample('love',4).s.extraSnow,undefined);
});
