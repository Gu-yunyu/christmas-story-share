import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { createCelestial } from '../src/winter/Celestial.js';
import { skyDirections, projectChart, flightPaths, crown, stagger } from '../src/winter/returnPath.js';
import { lensAt, setCamera, FOLLOW_DELAY } from '../src/winter/camera.js';
import { cues, score } from '../src/winter/score.js';
import { relightGLSL } from '../src/winter/fir/Relight.js';

const aspects=[.3,.375,390/844,16/9,844/390];
const near=(a,b,e=1e-8)=>assert.ok(Math.abs(a-b)<e,`${a} differs from ${b}`);
const cameraAt=(t,aspect)=>{
  const camera=new PerspectiveCamera(38,aspect,.007,190);
  setCamera(camera,lensAt(t,aspect),aspect);
  return camera;
};
const projectRay=(v,camera)=>v.clone().transformDirection(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);

test('星座方向固定在天球，平移不拖动，转向和视角改变投影',()=>{
  const chart=skyDirections(16/9),camera=cameraAt(cues.breathe,16/9);
  const before=projectChart(chart,camera,1366,768);
  camera.position.add(new Vector3(9,-12,5));
  camera.updateMatrixWorld();
  assert.deepEqual(projectChart(chart,camera,1366,768),before);
  camera.rotateY(.08);camera.updateMatrixWorld();
  const rotated=projectChart(chart,camera,1366,768);
  assert.ok(Math.abs(rotated[0].x-before[0].x)>80);
  camera.fov+=9;camera.updateProjectionMatrix();
  assert.ok(projectChart(chart,camera,1366,768)[0].width<rotated[0].width);
  for(const {lines,source} of chart){
    assert.ok(lines.flat().includes(source));
    for(const ray of lines.flat())near(ray.length(),1);
  }
});

test('极窄竖屏至横屏，全程星座轮廓和动态点击框留在画面内',()=>{
  for(const aspect of aspects){
    const chart=skyDirections(aspect),w=aspect*1000,h=1000;
    let first;
    for(let t=cues.points;t<=cues.end;t+=.2){
      const camera=cameraAt(t,aspect),bounds=projectChart(chart,camera,w,h);
      for(const {lines} of chart)for(const ray of lines.flat()){
        const p=projectRay(ray,camera);
        assert.ok(Math.abs(p.x)<.94 && Math.abs(p.y)<.94,`${aspect} at ${t}`);
      }
      for(const box of bounds){
        assert.ok(box && box.width>0 && box.height>0);
        assert.ok(box.x-box.width/2>0 && box.x+box.width/2<w);
        assert.ok(box.y-box.height/2>0 && box.y+box.height/2<h);
      }
      first??=bounds;
      if(t>cues.lit)assert.ok(Math.abs(first[0].y-bounds[0].y)>50);
    }
  }
});

test('双星错峰0.29秒起飞，保持不对称空间轨迹并同时归于树尖',()=>{
  near(stagger,.29);
  for(const aspect of aspects)for(const calm of [false,true]){
    const paths=flightPaths(skyDirections(aspect),aspect,calm);
    near(paths[1].start-paths[0].start,.29);
    const early=cues.detach+.2;
    assert.ok(paths[0].at(early).distanceTo(paths[0].at(paths[0].start))>.01);
    near(paths[1].at(early).distanceTo(paths[1].at(paths[1].start)),0);
    assert.ok(Math.abs(paths[0].at(cues.weave).z-paths[1].at(cues.weave).z)>1.5);
    for(const path of paths){
      near(path.at(cues.crown).distanceTo(crown),0);
      near(path.at(cues.crown+4).distanceTo(crown),0);
      const start=path.at(path.start);
      assert.ok(start.y>31 && start.z<0);
    }
  }
});

test('连续三维贝塞尔路径在每个拍点保持位置和速度连续',()=>{
  const boundaries=[cues.detach,cues.detach+.29,cues.fall,cues.fall+.18,
    cues.return,cues.return+.11,cues.horizon,cues.horizon+.07,cues.weave,
    cues.weave+.88,cues.weave+.95,cues.fuse,cues.fuse+.71,cues.fuse+.87,
    cues.crown-.48,cues.crown-.46,cues.crown];
  for(const aspect of aspects)for(const calm of [false,true]){
    for(const path of flightPaths(skyDirections(aspect),aspect,calm)){
      for(const t of boundaries){
        const epsilon=.0001,p=path.at(t),a=path.at(t-epsilon),b=path.at(t+epsilon);
        assert.ok(a.distanceTo(b)<.003);
        const left=p.clone().sub(a).divideScalar(epsilon);
        const right=b.clone().sub(p).divideScalar(epsilon);
        assert.ok(left.distanceTo(right)<.02,`${aspect} at ${t}`);
      }
    }
  }
});

test('摄影机延迟0.34秒跟随，平滑下降拉远且无抬头反弹',()=>{
  near(FOLLOW_DELAY,.34);
  for(const aspect of aspects)for(const calm of [false,true]){
    const first=lensAt(cues.detach,aspect,calm);
    assert.deepEqual(lensAt(cues.detach+FOLLOW_DELAY,aspect,calm),first);
    let last=first,lastPitch=Infinity;
    for(let t=cues.detach;t<cues.lit;t+=1/60){
      const lens=lensAt(t,aspect,calm);
      assert.ok(Object.values(lens).every(Number.isFinite));
      const pitch=Math.atan2(lens.ty-lens.y,Math.hypot(lens.tx-lens.x,lens.tz-lens.z));
      assert.ok(pitch<=lastPitch+1e-8);
      assert.ok(lens.y<=last.y+1e-8);
      assert.ok(lens.z>=last.z-1e-8);
      assert.ok(Math.abs(lens.y-last.y)<.12);
      assert.ok(Math.abs(lens.fov-last.fov)<.06);
      last=lens;lastPitch=pitch;
    }
    near(last.y,4.43);
    assert.ok(last.z>21.6 && last.fov>=38);
  }
});

test('红星汇合前保持暗树，高潮后光波由顶到底推进',()=>{
  for(let t=cues.scatter;t<cues.crown;t+=.037){
    const s=score(t,12);
    assert.equal(s.relight,0);
    near(s.light,.038);
  }
  assert.equal(score(cues.crown,12).relight,0);
  near(score((cues.crown+cues.lit)/2,12).relight,.5);
  assert.equal(score(cues.lit,12).relight,1);
  assert.ok(score(cues.crown+.4,12).light<.1);
  assert.ok(score(cues.lit,12).light>.99);
  const garland=readFileSync(new URL('../src/winter/fir/Garland.js',import.meta.url),'utf8');
  assert.match(garland,/amp\*=\.15\+\.85\*light\.a/);
  assert.match(relightGLSL,/mix\(8\.49,-1\.86,relight\)/);
  assert.match(relightGLSL,/return vec4\(light,on\)/);
  for(const file of ['Foliage.js','Garland.js','Ornaments.js']){
    assert.match(readFileSync(new URL('../src/winter/fir/'+file,import.meta.url),'utf8'),/relightGLSL/);
  }
});

test('三维粒子在跳转、暂停和重播后可复现，缓冲区不会越界',()=>{
  for(const [mobile,aspect] of [[false,16/9],[true,.375]]){
    const scene=new Scene(),celestial=createCelestial(scene,{mobile,calm:false});
    const camera=new PerspectiveCamera();
    const at=t=>{
      setCamera(camera,lensAt(t,aspect),aspect);
      const s={...score(t,12),time:t,pulse:.2,secret:0};
      celestial.update(s,camera,aspect*1000,1000);
      const points=celestial.group.children.find(o=>o.isPoints);
      const g=points.geometry,n=g.drawRange.count;
      assert.ok(n<=g.attributes.position.count);
      const values=Array.from(g.attributes.position.array.slice(0,n*3));
      assert.ok(values.every(Number.isFinite));
      if(s.comets)s.comets.forEach((p,i)=>near(p.distanceTo(celestial.pathsFor(aspect)[i].at(t)),0));
      return {n,values,bounds:s.starBounds};
    };
    const first=at(cues.fuse+.22);
    assert.ok(first.n>500);
    at(cues.crown+.8);at(cues.points+.5);at(cues.end);at(-1);
    assert.deepEqual(at(cues.fuse+.22),first);
    for(let t=cues.awake;t<cues.lit;t+=.25)at(t);
    scene.traverse(o=>{o.geometry?.dispose();o.material?.dispose()});
  }
});

test('回程节点对应音乐拍点，前半段剧情与结尾顺序保留',()=>{
  const expected={tree:15.36,orbit:29.90,glass:44.45,album:59,scatter:117.18,
    points:124.45,awake:131.72,breathe:133.54,detach:135.36,fall:137.18,
    horizon:140.81,weave:142.63,fuse:144.45,crown:146.27,lit:148.09};
  for(const [key,value] of Object.entries(expected))near(cues[key],value,.011);
  assert.ok(cues.end>178 && cues.end<180);
  assert.equal(score(50,12).montage,0);
  assert.equal(score(50,12).memory,1);
  assert.equal(score(20,12).relight,1);
});
