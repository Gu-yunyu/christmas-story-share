import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FIGURE_CUE_SECONDS,DORIA_LIFT_RATIO,LUBU_DROP_RATIO,
  characterCueAt,dialogueFigurePose,cableAnchorOffset,
} from '../src/winter/fir/Figures.js';

test('朵莉亚和吕布独立彩蛋在六秒内触发各自挂件效果',()=>{
  const d0=characterCueAt('doria',0,.78);
  const d1=characterCueAt('doria',2.5,.78);
  const d2=characterCueAt('doria',5,.78);
  const l0=characterCueAt('lubu',0,.78);
  const l1=characterCueAt('lubu',2.5,.78);
  const l2=characterCueAt('lubu',4.7,.78);
  assert.equal(d0.lift,0);
  assert.ok(d0.accent[2]>d0.accent[0]);
  assert.ok(d1.bubbles>0&&d1.water>0);
  assert.ok(Math.abs(d2.lift-.78*DORIA_LIFT_RATIO)<1e-9);
  assert.ok(l0.accent[0]>l0.accent[2]);
  assert.ok(l1.comet>0);
  assert.ok(l2.fire>0&&l2.sway!==0);
  assert.ok(l2.shock>=0);
  assert.equal(characterCueAt('lubu',FIGURE_CUE_SECONDS,.78).active,false);
  assert.equal(characterCueAt('invalid',2,.78),null);
});

test('双人对白下降动作严格按人物高度40%缩放并支持还原',()=>{
  const diameter=.91;
  const start=dialogueFigurePose({lower:0},diameter);
  const end=dialogueFigurePose({lower:1,ring:1},diameter);
  const reduced=dialogueFigurePose({lower:1,wobble:.3,ring:1},diameter,true);
  assert.equal(start.drop,0);
  assert.equal(end.drop,diameter*LUBU_DROP_RATIO);
  assert.equal(end.wobble,0);
  assert.equal(end.ring,1);
  assert.equal(reduced.drop,end.drop);
  assert.equal(reduced.wobble,0);
  assert.equal(dialogueFigurePose({lower:0},diameter).drop,0);
});

test('可动挂绳只在靠近挂环的端点伸缩，锚点在 rise/drop 后保持固定',()=>{
  const bottom=-.316,top=.021;
  const pose={rise:.08,drop:.31};
  assert.equal(cableAnchorOffset(bottom,bottom,top,pose),0);
  assert.ok(Math.abs(cableAnchorOffset(top,bottom,top,pose)-.23)<1e-12);
  assert.ok(Math.abs(cableAnchorOffset((bottom+top)/2,bottom,top,pose)-.115)<1e-12);
  assert.equal(cableAnchorOffset(.5,top,bottom,pose),0);
});

test('两种彩蛋均在第六秒恢复自然光、挂点与普通摆动',()=>{
  for(const id of ['doria','lubu']){
    const almostDone=characterCueAt(id,5.9,1);
    const done=characterCueAt(id,6,1);
    assert.ok(almostDone.ring>0);
    assert.equal(done.active,false);
    assert.equal(done.ring,0);
    assert.equal(done.lift,0);
    assert.equal(done.drop,0);
  }
  assert.equal(FIGURE_CUE_SECONDS,6);
});
