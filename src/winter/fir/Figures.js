import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { smooth } from '../score.js';
import { relightGLSL } from './Relight.js';
import { mounts, centreY, hookY, hookPosition, swingAngle } from './FigureLayout.js';

const V=THREE.Vector3;
const urlBase=(import.meta.env?.BASE_URL ?? './')+'winter/figures/';
const clamp=x=>Math.max(0,Math.min(1,Number(x)||0));

export const FIGURE_CUE_SECONDS=6;
export const LUBU_DROP_RATIO=.4;
export const DORIA_LIFT_RATIO=.14;

export function characterCueAt(id,elapsed,diameter=1,calm=false) {
  if(id!=='doria'&&id!=='lubu')return null;
  const time=Math.max(0,Number(elapsed)||0);
  const returnFade=1-smooth(5,6,time);
  const ring=smooth(0,.85,time)*returnFade;
  const accent=id==='doria'?[.18,.82,1]:[1,.37,.1];
  const lift=id==='doria'
    ? diameter*DORIA_LIFT_RATIO*smooth(4.5,5,time)*returnFade
    : 0;
  return {
    active:time<FIGURE_CUE_SECONDS,
    ring:time<FIGURE_CUE_SECONDS?ring:0,
    lift:time<FIGURE_CUE_SECONDS?lift:0,
    drop:0,
    accent,
    bubbles:id==='doria'?smooth(2,3,time)*(1-smooth(5,6,time)):0,
    water:id==='doria'?smooth(2,3,time)*(1-smooth(5.4,6,time)):0,
    comet:id==='lubu'?smooth(1,3,time)*(1-smooth(5,6,time)):0,
    shock:id==='lubu'?smooth(3,4,time)*(1-smooth(5,6,time)):0,
    fire:id==='lubu'?smooth(4,5,time)*(1-smooth(5,6,time)):0,
    sway:calm?0:(id==='lubu'&&time>=4.55&&time<5.25
      ? .045*Math.sin((time-4.55)*Math.PI*4)*smooth(4.55,4.7,time)*returnFade : 0),
  };
}

export function dialogueFigurePose({lower=0,wobble=0,ring=0}={},diameter=1,calm=false) {
  const weight=clamp(lower);
  return {
    drop:diameter*LUBU_DROP_RATIO*weight,
    rise:0,
    ring:clamp(ring),
    wobble:calm?0:Number(wobble)||0,
    accent:[1,.42,.12],
  };
}

// The collar cable remains fixed at its tree-side endpoint as the pendant
// rises or drops. Vertices at its ring-side endpoint follow the pendant.
export function cableAnchorOffset(y,bottom,top,{rise=0,drop=0}={}) {
  if(!(top>bottom))return 0;
  const p=clamp((y-bottom)/(top-bottom));
  const eased=p*p*(3-2*p);
  return (drop-rise)*eased;
}

// The two supplied assets are static, untextured meshes. Bake the transforms
// and constant material parameters once, keeping the original vertex paint.
// This gives the 30 and 61 primitives a single draw per character.
function combine(parts) {
  const pieces=[];
  try {
    for(const {geometry,material,transform,component=0} of parts) {
      const position=geometry.getAttribute('position');
      const color=geometry.getAttribute('color');
      const piece=new THREE.BufferGeometry();
      pieces.push(piece);
      piece.setAttribute('position',position.clone());
      piece.setAttribute('normal',geometry.getAttribute('normal').clone());
      piece.setIndex(geometry.index?.clone()??Array.from({length:position.count},(_,i)=>i));
      if(transform)piece.applyMatrix4(transform);
      const albedo=new Float32Array(position.count*3);
      const glow=new Float32Array(position.count*3);
      const finish=new Uint8Array(position.count*4);
      const base=material.color,emission=material.emissive.clone().multiplyScalar(material.emissiveIntensity);
      const surface=[material.metalness,material.roughness,material.clearcoat??0,material.sheen??0]
        .map(k=>Math.round(255*k));
      for(let i=0;i<position.count;i++){
        albedo[3*i]=base.r*(color?color.getX(i):1);
        albedo[3*i+1]=base.g*(color?color.getY(i):1);
        albedo[3*i+2]=base.b*(color?color.getZ(i):1);
        emission.toArray(glow,i*3);
        finish.set(surface,i*4);
      }
      piece.setAttribute('albedo',new THREE.BufferAttribute(albedo,3));
      piece.setAttribute('glow',new THREE.BufferAttribute(glow,3));
      piece.setAttribute('finish',new THREE.BufferAttribute(finish,4,true));
      piece.setAttribute('component',new THREE.BufferAttribute(new Float32Array(position.count).fill(component),1));
    }
    const merged=mergeGeometries(pieces);
    if(!merged)throw new Error('Incompatible figure geometry');
    return merged;
  } finally {
    for(const piece of pieces)piece.dispose();
  }
}

function figureMaterial(accent,lighting,{bail=false,cableBottom=0,cableTop=0,diameter=1}={}) {
  return new THREE.ShaderMaterial({
    uniforms:{...lighting,accent:{value:new V(...accent)},cueAccent:{value:new V(...accent)},
      cueGlow:{value:0},ringCenter:{value:new V()},ringMaterial:{value:bail?1:0},
      cableRise:{value:0},cableDrop:{value:0},cableBottom:{value:cableBottom},
      cableTop:{value:cableTop},pendantDiameter:{value:diameter}},
    side:THREE.DoubleSide,
    vertexShader:`
      attribute vec3 albedo,glow;
      attribute vec4 finish;
      attribute float component;
      uniform float cableRise,cableDrop,cableBottom,cableTop;
      varying vec3 P,N,paint,emission;
      varying vec4 surface;
      void main(){
        vec3 vertex=position;
        if(component>.5 && component<1.5 && cableTop>cableBottom){
          float edge=smoothstep(cableBottom,cableTop,position.y);
          vertex.y+=(cableDrop-cableRise)*edge;
        }
        vec4 world=modelMatrix*vec4(vertex,1.);
        P=world.xyz;
        N=mat3(modelMatrix)*normal;
        paint=albedo;
        emission=glow;
        surface=finish;
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader:`
      ${relightGLSL}
      uniform vec3 accent;
      uniform vec3 cueAccent,ringCenter;
      uniform float cueGlow,ringMaterial;
      varying vec3 P,N,paint,emission;
      varying vec4 surface;
      void main(){
        vec3 n=normalize(N)*(gl_FrontFacing?1.:-1.);
        vec3 eye=normalize(cameraPosition-P);
        vec3 key=normalize(vec3(-.46,.78,.93));
        float diffuse=max(0.,dot(n,key));
        float velvet=surface.w;
        float facing=clamp(dot(n,eye),0.,1.);
        float rim=pow(1.-facing,2.6);
        float metal=surface.x,rough=surface.y,coat=surface.z;
        // A broad, camera-facing fill keeps the tiny faces clear at tree scale.
        vec3 light=vec3(.21,.22,.29)+vec3(.71,.66,.58)*diffuse+.28*facing;
        vec3 color=paint*light*(1.-.28*metal);
        float shine=pow(max(dot(n,normalize(key+eye)),0.),mix(130.,9.,rough));
        vec3 specular=mix(vec3(.11+.23*coat),paint,metal);
        color+=shine*specular*(1.4-rough);
        vec3 reflection=reflect(-eye,n);
        float strip=smoothstep(.42,.86,reflection.y);
        color+=paint*metal*(.09+.52*strip);
        float edgeLight=max(0.,dot(n,normalize(vec3(sign(P.x),.32,-.18))));
        color+=accent*(rim*(.10+.33*edgeLight+.13*velvet)+.17*paint*edgeLight);
        color=mix(color,cueAccent,clamp(cueGlow*.24,0.,.26));
        float bail=ringMaterial*exp(-length(P-ringCenter)*72.)*cueGlow;
        color+=cueAccent*bail*2.15;
        color+=vec3(.83,.91,1.)*pow(max(0.,dot(n,normalize(eye+vec3(.91,.28,.19)))),50.)*
          (.07+.65*metal+.32*coat);
        color+=emission;
        // Our lake and depth-of-field passes both consume display-space RGB.
        vec3 rgb=sRGBTransferOETF(vec4(color,1.)).rgb;
        gl_FragColor=vec4(relitSurface(rgb,P),1.);
      }`,
  });
}

function suspension(mount,diameter) {
  const bottom=centreY-hookY+mount.socket[1]*diameter/.78;
  const ring=centreY-hookY+diameter*.5+.045;
  const gold=new THREE.MeshStandardMaterial({color:0xffc259,metalness:.8,roughness:.22,emissive:0x7c480e});
  const enamel=new THREE.MeshStandardMaterial({color:new THREE.Color(...mount.accent),
    emissive:new THREE.Color(...mount.accent),emissiveIntensity:.58,roughness:.17,metalness:.3});
  const parts=[];
  function add(geometry,y,material=gold,component=0) {
    parts.push({geometry:geometry.translate(0,y,0),material,component});
  }
  function filament(a,b,radius,component=0) {
    add(new THREE.CylinderGeometry(radius,radius,b-a,7),.5*(a+b),gold,component);
  }
  // The gilded thread ends at a bail above the curl/antlers. A short pin
  // seats the bail in the crown itself rather than floating above the hat.
  filament(ring+.029,.021,.0052,1);
  add(new THREE.TorusGeometry(.032,.0063,7,24),ring);
  filament(bottom-.012,ring-.029,.0048);
  add(new THREE.SphereGeometry(.014,10,7),bottom);
  add(new THREE.SphereGeometry(.012,10,7),ring+.043);
  add(new THREE.OctahedronGeometry(.021),ring+.075,enamel);
  add(new THREE.SphereGeometry(.018,10,7),0);
  try {return combine(parts)}
  finally {
    for(const part of parts)part.geometry.dispose();
    gold.dispose();enamel.dispose();
  }
}

function release(group) {
  const materials=new Set();
  group.traverse(node=>{
    if(!node.isMesh)return;
    node.geometry.dispose();
    materials.add(node.material);
  });
  materials.forEach(material=>material.dispose());
  group.removeFromParent();
}

function makePendant(source,mount,diameter,lighting) {
  const parts=[];
  source.updateMatrixWorld(true);
  source.traverse(node=>{
    if(node.isMesh)parts.push({geometry:node.geometry,material:node.material,transform:node.matrixWorld});
  });
  if(!parts.length)throw new Error('Empty figure');
  const body=combine(parts);
  body.computeBoundingBox();
  const size=body.boundingBox.getSize(new V());
  if(!Number.isFinite(size.y) || size.y<=0){body.dispose();throw new Error('Invalid figure height')}
  const k=diameter/size.y;
  body.center().scale(k,k,k);
  const pivot=new THREE.Group();
  pivot.name=mount.id;
  pivot.position.fromArray(hookPosition(mount,diameter));
  pivot.rotation.set(0,THREE.MathUtils.degToRad(mount.yaw),0,'ZXY');
  const cableBottom=centreY-hookY+diameter*.5+.045+.029;
  const cableTop=.021;
  const bodyMaterial=figureMaterial(mount.accent,lighting,{diameter});
  const bailMaterial=figureMaterial(mount.accent,lighting,{bail:true,cableBottom,cableTop,diameter});
  const figure=new THREE.Mesh(body,bodyMaterial);
  figure.name=mount.id+'-figure';
  const [dx,,dz]=mount.socket;
  figure.position.set(-dx*diameter/.78,centreY-hookY,-dz*diameter/.78);
  const thread=new THREE.Mesh(suspension(mount,diameter),bailMaterial);
  thread.name=mount.id+'-bail';
  pivot.add(figure,thread);
  return {pivot,mount,diameter,bodyMaterial,bailMaterial};
}

async function loadModel(id,signal) {
  const response=await fetch(urlBase+id+'.glb',{signal});
  if(!response.ok)throw new Error('HTTP '+response.status);
  const {scene}=await new GLTFLoader().parseAsync(await response.arrayBuffer(),'');
  return scene;
}

// The stage owns this pair once. Photo edits re-parent it before the old
// tree is released, so no fetch or geometry is duplicated on a rebuild.
export function createFigures({diameter,calm=false,load=loadModel}) {
  const group=new THREE.Group();
  group.name='Collectible pendants';
  group.visible=false;
  const lighting={
    relight:{value:1},cometPower:{value:0},
    silverStar:{value:new V()},roseStar:{value:new V()},
  };
  const controller=new AbortController();
  const figures=[];
  const poses={
    doria:characterCueAt('doria',0,diameter,calm),
    lubu:characterCueAt('lubu',0,diameter,calm),
  };
  function applyPose(figure,pose) {
    const {pivot,diameter:height,bailMaterial,bodyMaterial}=figure;
    pivot.position.y=hookY+(pose.rise||0)-(pose.drop||0);
    for(const material of [bailMaterial,bodyMaterial]){
      material.uniforms.cueGlow.value=pose.ring||0;
      material.uniforms.cueAccent.value.set(...(pose.accent||figure.mount.accent));
    }
    const localRing=centreY-hookY+height*.5+.045;
    bailMaterial.uniforms.ringCenter.value.set(pivot.position.x,pivot.position.y+localRing,pivot.position.z);
    bailMaterial.uniforms.cableRise.value=pose.lift||pose.rise||0;
    bailMaterial.uniforms.cableDrop.value=pose.drop||0;
  }
  const ready=Promise.all(mounts.map(async mount=>{
    let source;
    try {
      source=await load(mount.id,controller.signal);
      if(controller.signal.aborted)return;
      const pivot=makePendant(source,mount,diameter,lighting);
      group.add(pivot.pivot);
      figures.push(pivot);
      applyPose(pivot,poses[mount.id]);
    } catch(error) {
      if(!controller.signal.aborted)console.warn('挂件未能载入',mount.id,error);
    } finally {
      if(source)release(source);
    }
  }));
  function update({t,growth,relight,cometPower,comets}) {
    const reveal=smooth(hookY+.11,hookY+.76,growth*8.75);
    group.visible=reveal>.002 && figures.length>0;
    if(!group.visible)return;
    lighting.relight.value=relight;
    lighting.cometPower.value=comets?cometPower:0;
    if(comets){
      lighting.silverStar.value.copy(comets[0]);
      lighting.roseStar.value.copy(comets[1]);
    }
    for(const figure of figures){
      const {pivot,mount}=figure;
      pivot.rotation.z=swingAngle(mount,t,calm)+(poses[mount.id]?.sway||poses[mount.id]?.wobble||0);
      pivot.scale.setScalar(reveal);
      applyPose(figure,poses[mount.id]||{});
    }
  }
  function setCue(id,elapsed,{calm:reduced=calm}={}){
    if(!mounts.some(mount=>mount.id===id))return null;
    const pose=characterCueAt(id,elapsed,diameter,reduced);
    poses[id]=pose;
    const figure=figures.find(item=>item.mount.id===id);
    if(figure)applyPose(figure,pose);
    return pose;
  }
  function setDialoguePose(pose){
    const next=dialogueFigurePose(pose,diameter,calm);
    poses.lubu=next;
    const figure=figures.find(item=>item.mount.id==='lubu');
    if(figure)applyPose(figure,next);
    return next;
  }
  function dispose() {
    controller.abort();
    release(group);
    group.clear();
    figures.length=0;
  }
  return {group,ready,update,setCue,setDialoguePose,diameter,dispose};
}
