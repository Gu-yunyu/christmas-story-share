import test from 'node:test';
import assert from 'node:assert/strict';
import { albumAt, bar, beat, cues, pulseAt, score } from '../src/winter/score.js';
import { PerspectiveCamera } from 'three';
import { setCamera, lensAt } from '../src/winter/camera.js';
import { skyDirections, projectChart } from '../src/winter/returnPath.js';

test('邀请页静候点击，树成型后方可进入水晶球',()=>{
  const intro=score(-1,12);
  assert.equal(intro.growth+intro.memory+intro.wake+intro.text,0);
  assert.equal(score(cues.tree,12).growth,1);
  assert.equal(score(cues.orbit,12).memory,0);
  assert.equal(score(cues.glass+4,12).montage,0);
  assert.equal(score(cues.album,12).single,1);
});

test('实际音乐的半速重拍和最后一轮烟花',()=>{
  assert.ok(Math.abs(bar(96)-175.36)<.01);
  assert.equal(pulseAt(0),0);
  for (let i=0;i<=96;i++) assert.ok(pulseAt(bar(i))>.99);
  assert.ok(pulseAt(bar(5)+beat)<.45);
});

test('照片数量变化时保留顺序和整拍边界，并留出全屏拼贴时间',()=>{
  for (const n of [1,5,7,12,25,41]) {
    assert.equal(albumAt(n,0),0);
    for (let i=1;i<=n;i++) {
      const t=cues.album+Math.round(120*i/n)*beat;
      assert.ok(Math.abs(albumAt(n,t)-i)<1e-8);
      assert.ok(albumAt(n,t-.07)<i);
    }
    assert.equal(albumAt(n,cues.scatter),n);
    assert.ok(cues.scatter-cues.full>3);
  }
});

test('拼贴、双光点、星座、红星、告白依次发生',()=>{
  assert.equal(score(cues.scatter,12).gather,0);
  assert.equal(score(cues.points,12).gather,1);
  assert.equal(score(cues.points,12).wake,0);
  assert.equal(score(cues.return,12).wake,1);
  assert.equal(score(cues.return,12).meet,0);
  assert.equal(score(cues.crown,12).meet,1);
  assert.equal(score(cues.crown,12).text,0);
  assert.equal(score(cues.end,12).text,1);
  assert.ok(cues.end<197.38);
});

test('横竖屏星座坐标和点击范围均留在天幕内',()=>{
  for (const [w,h] of [[1366,768],[844,390],[390,844],[320,568]]) {
    const camera=new PerspectiveCamera();
    setCamera(camera,lensAt(cues.end,w/h),w/h);
    const [cap,aqr]=projectChart(skyDirections(w/h),camera,w,h);
    assert.ok(cap.x<.5*w&&aqr.x>.5*w);
    for (const star of [cap,aqr]) {
      assert.ok(star.x-star.width/2>0 && star.x+star.width/2<w);
      assert.ok(star.y-star.height/2>0 && star.y+star.height/2<h*.45);
    }
  }
});
