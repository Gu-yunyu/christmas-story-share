import * as THREE from 'three';
import { createFir } from './Fir.js';
import { createFigures } from './fir/Figures.js';
import { createLakeside } from './Lakeside.js';
import { createPassage } from './Passage.js';
import { createGround } from './Ground.js';
import { createWorld } from './World.js';
import { createLens } from './Lens.js';
import { lensAt, setCamera } from './camera.js';
import { createCelestial } from './Celestial.js';
import { crown } from './returnPath.js';
import { TONE_CONFIG } from './tone.js';
import { applyVoiceShot } from './voice/effects.js';
import { drawCharacterOverlay } from './voice/effects.js';
import { createGalaxy } from './Galaxy.js';

// Replacing a photograph should release its old atlas and glass texture while
// leaving the lake, village and shared environment probe alive.
function releaseGroup(group,environment) {
  const geometries=new Set(),materials=new Set(),textures=new Set();
  group.traverse(object=>{
    if(object.isInstancedMesh)object.dispose();
    if(object.geometry)geometries.add(object.geometry);
    for(const material of [object.material].flat().filter(Boolean)){
      materials.add(material);
      for(const value of Object.values(material))if(value?.isTexture)textures.add(value);
      for(const uniform of Object.values(material.uniforms??{}))if(uniform.value?.isTexture)textures.add(uniform.value);
    }
  });
  group.removeFromParent();
  geometries.forEach(geometry=>geometry.dispose());
  materials.forEach(material=>material.dispose());
  textures.forEach(texture=>{if(texture!==environment)texture.dispose()});
}

export async function createStage(canvas,memories,mobile,calm) {
  const renderer=new THREE.WebGLRenderer({canvas,antialias:!mobile,powerPreference:'high-performance'});
  const scene=new THREE.Scene();
  const camera=new THREE.PerspectiveCamera(38,1,.007,190);
  const [world,village]=await Promise.all([createWorld(scene,mobile),createLakeside(scene,{mobile})]);
  const celestial=createCelestial(scene,{mobile,calm});
  const galaxy=createGalaxy(scene,{mobile,calm});
  const post=createLens(renderer,mobile);
  let tone='pink';
  const buildFir=images=>createFir({mobile,portrait:images.portrait,
    treePhotos:images.treePhotos??images.photos.slice(0,6),theme:TONE_CONFIG[tone].theme});
  let fir=buildFir(memories);
  const figures=createFigures({diameter:2*fir.crystal.userData.radius,calm});
  fir.group.add(figures.group);
  scene.add(fir.group);
  const ground=createGround(scene,{mobile,shadows:fir.shadows});
  let passage=createPassage(scene,{mobile,crystal:fir.crystal});
  const probe=new THREE.WebGLCubeRenderTarget(mobile?96:160);
  const capture=new THREE.CubeCamera(.045,190,probe);
  capture.position.set(0,4.2,1.96);
  const point=new THREE.Vector3();
  let reflected=false;
  function captureSurroundings() {
    const omitted=[world.water,world.flakes,fir.crystal,celestial.group];
    const before=omitted.map(o=>o.visible);
    for(const obj of omitted)obj.visible=false;
    capture.update(renderer,scene);
    omitted.forEach((obj,i)=>obj.visible=before[i]);
    scene.environment=probe.texture;
    reflected=true;
  }
  function draw(w,h,s) {
    const {t}=s;
    canvas.hidden=s.memory===1 && !s.gather;
    if(canvas.hidden) return;
    if(canvas.width!==w || canvas.height!==h) renderer.setSize(w,h,false);
    const lens=lensAt(t,w/h,calm,celestial.pathsFor(w/h));
    applyVoiceShot(s,lens,w/h,calm);
    setCamera(camera,lens,w/h);
    const project=y=>{
      point.set(0,y,0).project(camera);
      return {x:w*(.5+.5*point.x),y:h*(.5-.5*point.y)};
    };
    s.base=project(0);s.tip=project(crown.y);
    celestial.update(s,camera,w,h);
    galaxy.update(s,camera,w,h);
    world.update(s,lens,h);
    village.update(s);
    ground.update(s);
    fir.update(s);
    figures.update(s);
    if(s.characterCue?.id)figures.setCue(s.characterCue.id,s.characterCue.elapsed,{calm});
    if(s.dialoguePose)figures.setDialoguePose(s.dialoguePose);
    if(!reflected && s.growth>=1 && fir.group.visible && s.relight===1)captureSurroundings();
    passage.update(s);
    if(s.portraitReveal && fir.crystal.userData.lens.portrait.value){
      fir.crystal.userData.lens.reveal.value=s.portraitReveal;
      fir.crystal.position.y+=(4.2-fir.crystal.position.y)*s.portraitReveal;
    }
    post.render(scene,camera,w,h,lens,t,calm);
  }
  return {
    draw,
    figuresReady:figures.ready,
    dispose(){
      galaxy.dispose();
      figures.dispose();
      world.water.removeFromParent();
      world.water.geometry.dispose();
      world.water.dispose();
      releaseGroup(scene,probe.texture);
      probe.dispose();
      post.dispose();
      renderer.dispose();
    },
    setTone(next){
      tone=TONE_CONFIG[next]?next:'pink';
      fir.setTheme(TONE_CONFIG[tone].theme);
      post.setTone(TONE_CONFIG[tone].gain);
    },
    setMemories(images){
      const nextFir=buildFir(images);
      const nextPassage=createPassage(scene,{mobile,crystal:nextFir.crystal});
      nextFir.group.add(figures.group);
      releaseGroup(passage.group,probe.texture);
      releaseGroup(fir.group,probe.texture);
      fir=nextFir;passage=nextPassage;
      scene.add(fir.group);
      reflected=false;
    },
  };
}
