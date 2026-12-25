import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three';
import { lensAt, setCamera, shots } from '../src/winter/camera.js';
import { cues } from '../src/winter/score.js';
import { story } from '../src/winter/story.js';

const ratios=[16/9,390/844,844/390];
const distance=lens=>Math.hypot(lens.x,lens.y-4.2,lens.z-1.96);
const orbitStart=cues.tree;

test('环绕时树居中，远岸和近岸产生不同的真实视差',()=>{
  const camera=new PerspectiveCamera(38,16/9,.007,190);
  const projected=[];
  for(const t of [orbitStart,orbitStart+1.2]){
    setCamera(camera,lensAt(t,16/9),16/9);
    assert.ok(Math.abs(new Vector3(0,4,0).project(camera).x)<1e-6);
    projected.push([-7,-29].map(z=>new Vector3(0,4,z).project(camera).x));
  }
  const [near,far]=projected[1].map((x,i)=>Math.abs(x-projected[0][i]));
  assert.ok(near>.03 && far>near*1.5);
});

test('五段运镜在所有关键点连续，无跳变或穿过玻璃背面',()=>{
  for(const aspect of ratios) {
    for(const [t] of shots) {
      const before=lensAt(t-.0001,aspect);
      const after=lensAt(t+.0001,aspect);
      for(const key of ['x','y','z','tx','ty','tz','fov','focus']) {
        assert.ok(Math.abs(before[key]-after[key])<.003,key+' at '+t);
      }
    }
    let last=Infinity;
    for(let t=cues.orbit;t<=cues.glass;t+=1/60) {
      const lens=lensAt(t,aspect);
      assert.ok(Object.values(lens).every(Number.isFinite));
      const depth=distance(lens);
      assert.ok(depth<last && depth>.39+.007);
      last=depth;
    }
  }
});

test('前景松枝进入焦点，微距时焦平面回到球壳，穿越前加速',()=>{
  const at=t=>lensAt(t,16/9);
  assert.ok(at(36.23).focus<distance(at(36.23))*.68);
  assert.ok(at(37.07).focus<distance(at(37.07))*.58);
  assert.ok(at(41.8).iris>at(34).iris*2);
  assert.ok(Math.abs(at(41.8).focus-(distance(at(41.8))-.39))<.09);
  assert.ok(at(43.8).crossing>.8);
  assert.ok(at(43).z-at(44).z>at(41).z-at(42).z);
});

test('水晶球始终留在横竖屏画面内，穿越后依旧是单张合照',()=>{
  const camera=new PerspectiveCamera(38,1,.007,190);
  for(const aspect of ratios){
    for(let t=30;t<cues.glass;t+=.05) {
      setCamera(camera,lensAt(t,aspect),aspect);
      const p=new Vector3(0,4.2,1.96).project(camera);
      assert.ok(Math.abs(p.x)<.6 && Math.abs(p.y)<.6);
    }
  }
  assert.ok(cues.album-cues.glass>14);
  assert.equal(story.signature,'稷');
});
