import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Scene, Vector3 } from 'three';
import {
  GALAXY_ANGULAR_SPEED, GALAXY_WIDTH_RATIO, createGalaxy, constellationGap, galaxyTimeline,
} from '../src/winter/Galaxy.js';
import { projectChart, skyDirections } from '../src/winter/returnPath.js';

test('星云、核心、旋臂和消散严格落在计划时间窗内',()=>{
  assert.equal(galaxyTimeline(2.49).visible,false);
  assert.equal(galaxyTimeline(2.5).visible,true);
  assert.equal(galaxyTimeline(2.5).nebula,0);
  assert.ok(galaxyTimeline(3).nebula>0);
  assert.equal(galaxyTimeline(3.5).core,0);
  assert.ok(galaxyTimeline(4.2).core>.5);
  assert.equal(galaxyTimeline(4.8).arms,0);
  assert.ok(galaxyTimeline(5.2).arms>0);
  assert.equal(galaxyTimeline(5.5).arms,1);
  assert.equal(galaxyTimeline(6.65).opacity,1);
  assert.ok(galaxyTimeline(7.3).opacity>0);
  assert.equal(galaxyTimeline(8).visible,false);
  assert.equal(galaxyTimeline(8).opacity,0);
});

test('旋转速度约为每秒四度，减少动态效果会停转并柔和淡出',()=>{
  const start=galaxyTimeline(5.5);
  const halfway=galaxyTimeline(6.075);
  const end=galaxyTimeline(6.65);
  assert.equal(start.rotation,0);
  assert.ok(Math.abs((halfway.rotation-start.rotation)/(6.075-5.5)-GALAXY_ANGULAR_SPEED)<1e-12);
  assert.ok(Math.abs(end.rotation-GALAXY_ANGULAR_SPEED*1.15)<1e-12);
  for(const time of [2.5,4,5.5,6.8,7.5])assert.equal(galaxyTimeline(time,true).rotation,0);
  assert.equal(galaxyTimeline(6.65,true).opacity,.68);
});

test('星系中心和宽度跟随两星座之间净空的86%',()=>{
  const gap=constellationGap([
    {x:310,y:280,width:100,height:130},
    {x:690,y:320,width:120,height:140},
  ],1000);
  assert.deepEqual(gap,{x:.495,y:300,width:270*GALAXY_WIDTH_RATIO/1000});
  assert.equal(constellationGap([null,{x:5,y:5,width:2,height:2}],100),null);
  assert.equal(constellationGap([
    {x:480,y:20,width:60,height:60},{x:520,y:20,width:60,height:60},
  ],1000),null);
});

test('只显示在星空语音彩蛋期间，点数固定且 dispose 释放场景资源',()=>{
  const desktopScene=new Scene(),phoneScene=new Scene();
  const desktop=createGalaxy(desktopScene,{mobile:false,calm:false});
  const phone=createGalaxy(phoneScene,{mobile:true,calm:true});
  assert.equal(desktop.count,40_000);
  assert.equal(phone.count,15_000);
  assert.equal(desktop.points.geometry.getAttribute('position').count,40_000);
  const camera=new PerspectiveCamera(38,1000/800,.01,100);
  camera.lookAt(0,0,-1);
  camera.updateProjectionMatrix();
  const s={voiceEffect:{effect:'stars',elapsed:5.8}};
  const projected=projectChart(skyDirections(1000/800),camera,1000,800);
  const gap=constellationGap(projected,1000);
  desktop.update(s,camera,1000,800);
  assert.equal(desktop.points.visible,true);
  const center=desktop.points.position.clone().project(camera);
  assert.ok(Math.abs(center.x-(gap.x*2-1))<1e-9);
  assert.ok(Math.abs(center.y-(1-2*gap.y/800))<1e-9);
  const [left,right]=[...projected].sort((a,b)=>a.x-b.x);
  const expectedGap=((right.x-right.width/2)-(left.x+left.width/2))*.86/1000;
  const frustumWidth=2*18*Math.tan(camera.fov*Math.PI/360)*camera.aspect;
  assert.ok(Math.abs(desktop.points.scale.x*2-frustumWidth*expectedGap)<1e-9);
  desktop.update({...s,voiceEffect:{effect:'love',elapsed:5.8}},camera,1000,800);
  assert.equal(desktop.points.visible,false);
  desktop.update({...s,voiceEffect:{effect:'stars',elapsed:8}},camera,1000,800);
  assert.equal(desktop.points.visible,false);
  phone.update(s,camera,1000,800);
  assert.equal(phone.points.visible,true);
  assert.equal(phone.points.material.uniforms.uCalm.value,1);
  desktop.dispose();
  phone.dispose();
  assert.equal(desktop.points.parent,null);
  assert.equal(phone.points.parent,null);
});
