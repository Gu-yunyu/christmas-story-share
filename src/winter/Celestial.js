import * as THREE from 'three';
import { smooth, range, mix, cues } from './score.js';
import { skyDirections, projectChart, flightPaths, skyView, home, skyFov } from './returnPath.js';

const V=THREE.Vector3;
const TAU=Math.PI*2;
const silver=[.67,.82,1], rose=[1,.49,.34];
const inks=[silver,rose];
const seed=n=>{const f=Math.sin(127.33*n+24.71)*17485.754;return f-Math.floor(f)};

// Order the connected segments by angular distance along the graph from
// the actual star touched by the incoming photograph. Branches can ignite
// simultaneously, but no isolated segment appears before its parent.
function trace({lines,source}) {
  const nodes=[],links=[],byRay=new Map();
  function get(ray) {
    const id=ray.toArray().join(',');
    if(!byRay.has(id)){
      const node={ray,d:ray.equals(source)?0:Infinity};
      nodes.push(node);byRay.set(id,node);
    }
    return byRay.get(id);
  }
  for(const line of lines){
    for(let i=1;i<line.length;i++){
      const a=get(line[i-1]),b=get(line[i]);
      links.push({a,b,len:a.ray.angleTo(b.ray)});
    }
  }
  for(let n=0;n<nodes.length;n++){
    for(const {a,b,len} of links){
      a.d=Math.min(a.d,b.d+len);
      b.d=Math.min(b.d,a.d+len);
    }
  }
  const total=Math.max(...links.map(({a,b,len})=>(a.d+b.d+len)*.5));
  for(const node of nodes)node.d/=total;
  for(const link of links)link.len/=total;
  return {nodes,links};
}

// A single mapped buffer covers star glints, broken filaments and both
// streams. All samples carry a world position, including the mirror pass.
function sprites(group,capacity) {
  const positions=new Float32Array(capacity*3);
  const colors=new Float32Array(capacity*3);
  const shape=new Float32Array(capacity*3);
  const geometry=new THREE.BufferGeometry();
  for(const [name,values] of [['position',positions],['tint',colors],['spec',shape]]){
    geometry.setAttribute(name,new THREE.BufferAttribute(values,3).setUsage(THREE.DynamicDrawUsage));
  }
  const material=new THREE.ShaderMaterial({
    uniforms:{height:{value:720}},
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    vertexShader:`
      uniform float height;
      attribute vec3 tint,spec;
      varying vec3 hue;
      varying float power,spikes;
      void main(){
        vec4 v=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*v;
        gl_PointSize=clamp(spec.x*height,1.,216.);
        hue=tint;power=spec.y;spikes=spec.z;
      }`,
    fragmentShader:`
      varying vec3 hue;
      varying float power,spikes;
      void main(){
        vec2 p=abs(gl_PointCoord*2.-1.);
        float r=length(p);
        if(r>=1.)discard;
        float spark=exp(-r*r*115.);
        float haze=pow(1.-r,3.);
        float rays=pow(max(0.,1.-min(p.x,p.y)*50.),2.)*pow(1.-r,2.);
        float body=mix(exp(-r*r*4.),spark+.34*haze+1.8*rays,spikes);
        gl_FragColor=vec4(hue+.41*spark*spikes,body*power);
      }`,
  });
  const mesh=new THREE.Points(geometry,material);
  mesh.frustumCulled=false;
  mesh.renderOrder=6;
  mesh.onBeforeRender=(renderer,scene,camera)=>{
    const target=renderer.getRenderTarget();
    material.uniforms.height.value=target ? target.height : renderer.domElement.height;
  };
  group.add(mesh);
  let count=0;
  return {
    add(p,size,alpha,c,spike=0) {
      if(alpha<.003 || size<=0)return;
      const i=count++*3;
      p.toArray(positions,i);
      colors.set(c,i);
      shape[i]=size;shape[i+1]=alpha;shape[i+2]=spike;
    },
    finish() {
      geometry.setDrawRange(0,count);
      for(const a of Object.values(geometry.attributes)){
        a.clearUpdateRanges();
        a.addUpdateRange(0,Math.max(3,count*3));
        a.needsUpdate=true;
      }
      count=0;
    }
  };
}

function starLines(group){
  const geometry=new THREE.BufferGeometry();
  const positions=new Float32Array(72*6);
  geometry.setAttribute('position',new THREE.BufferAttribute(positions,3).setUsage(THREE.DynamicDrawUsage));
  const mesh=new THREE.LineSegments(geometry,new THREE.LineBasicMaterial({
    color:0xffab86,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
  }));
  mesh.frustumCulled=false;
  mesh.renderOrder=5;
  group.add(mesh);
  let n=0;
  return {
    add(a,b){a.toArray(positions,n);b.toArray(positions,n+3);n+=6},
    finish(opacity){
      mesh.material.opacity=opacity;
      geometry.setDrawRange(0,n/3);
      geometry.attributes.position.needsUpdate=true;
      n=0;
    }
  };
}

function entryPath(ray,index,aspect,calm) {
  const depth=skyView.depth,dir=index?1:-1;
  const half=depth*Math.tan(skyFov(calm)*Math.PI/360);
  const y=home.y+depth*Math.tan(skyView.pitch);
  const start=new V(dir*.16*half*aspect/Math.cos(skyView.pitch),y,home.z-depth);
  const end=home.clone().addScaledVector(ray,-depth/ray.z);
  const first=start.clone().lerp(end,.28);
  const second=start.clone().lerp(end,.74);
  const reach=Math.min(1,aspect);
  first.x+=dir*3.2*reach;first.y+=index?-3.5:4.7;
  second.x-=dir*4.4*reach;second.y+=index?5.7:-4.3;
  first.z+=8;second.z+=3.4;
  return new THREE.CubicBezierCurve3(start,first,second,end);
}

// Compute a trail by sampling earlier positions on the same flight path.
// No frame history is needed to reproduce the correct trail after a seek.
function stream(points,at,t,start,end,index,unit,amount,alpha,calm,incoming) {
  if(t<start || t>end+1.38 || alpha<=.001)return;
  const ink=inks[index], hue=index?[1,.71,.48]:[.77,.93,1];
  const head=at(Math.min(t,end),new V());
  const fade=1-smooth(end,end+(incoming?.48:.24),t);
  const size=unit*(incoming?.88:1);
  const maxAge=(incoming?1.82:2.32)*(calm?.58:1);
  const first=range(0,.83,t-start);
  const pos=new V(), tangent=new V(), wing=new V(), halo=new V();
  const up=new V(0,0,1);
  const segments=calm?80:174;
  const len=Math.min(maxAge,t-start);
  for(let j=0;j<segments;j++){
    const age=(j+.35)*len/segments;
    const stamp=t-age;
    if(stamp>end)continue;
    const f=age/maxAge;
    const brightness=(1-f)**1.6*first*alpha;
    at(stamp,pos);
    const last=at(Math.max(start,stamp-.032),tangent);
    const speed=last.sub(pos).length();
    if(speed<.00003)continue;
    wing.crossVectors(tangent,up).normalize();
    const scale=(incoming?1.59:mix(1.96,.72,smooth(cues.horizon,cues.weave,stamp)));
    const width=scale*Math.sin(f*Math.PI)*(.42+.28*Math.sin(f*3));
    // Vary sampling density with projected motion. Keep the core soft and
    // let the two outer filaments open like the edges of a ribbon.
    const weight=Math.min(1,speed*9);
    const value=weight*brightness;
    const silk=mix(1.35,1.,smooth(cues.weave,cues.fuse,t));
    points.add(pos,size*.029,value*.125,ink);
    points.add(pos,size*.0068,value*.72*silk,hue);
    for(let edge=-1;edge<=1;edge+=2){
      const angle=6*f+stamp*1.98+edge*1.72+index*.91;
      halo.copy(pos).addScaledVector(wing,width*.65*Math.sin(angle));
      halo.z+=Math.cos(angle)*width*.57;
      points.add(halo,unit*.006,value*.48,ink);
      points.add(halo,unit*.018,value*.105,ink);
    }
    for(let k=0;k<amount;k++){
      const n=k+amount*j+169*index;
      const phase=seed(n)*TAU;
      const flutter=seed(n+11)**2;
      const shift=width*(.42+1.34*flutter);
      halo.copy(pos).addScaledVector(wing,shift*Math.sin(phase+t*1.3));
      halo.x+=shift*.53*Math.cos(phase*3+t);
      halo.y+=shift*.73*Math.cos(phase*2+t*.72);
      halo.z+=Math.cos(phase)*shift;
      points.add(halo,size*(.0016+.0053*seed(n+31)**3),value*(.43+.46*flutter),ink);
    }
  }
  const energy=alpha*fade;
  points.add(head,size*.152,energy*.39,ink);
  points.add(head,size*.058,energy*.98,ink);
  points.add(head,size*.084,energy,hue,1);
  points.add(head,size*.025,energy,[1,1,.98]);
}

export function createCelestial(scene,{mobile,calm}) {
  const group=new THREE.Group();
  group.name='Capricorn and Aquarius';
  scene.add(group);
  const sprites3D=sprites(group,8400), segments=starLines(group);
  const pos=new V(),mid=new V(),end=new V(),drift=new V();
  let ratio,chart,paths;
  function prepare(aspect){
    if(aspect===ratio)return;
    ratio=aspect;
    chart=skyDirections(aspect);
    paths=flightPaths(chart,aspect,calm);
    chart.forEach((shape,i)=>{
      Object.assign(shape,trace(shape));
      shape.entry=entryPath(shape.source,i,aspect,calm);
    });
  }
  function update(s,camera,w,h) {
    prepare(w/h);
    const {t,time,wake,pulse,secret}=s;
    const unit=Math.min(1,Math.pow(w/h,.77));
    const active=t>=cues.points-.01 && t<cues.crown+1.38;
    const breathing=range(cues.breathe,cues.detach,t);
    const flare=s.starFlare??Math.sin(breathing*Math.PI)**2;
    const traceGain=s.starTrace??(1-smooth(cues.breathe,cues.breathe+.25,t));
    const shed=smooth(cues.detach,cues.fall,t);
    const restore=smooth(cues.fuse,cues.lit,t);
    const steady=1-.69*shed+.48*restore;
    s.starBounds=wake===1?projectChart(chart,camera,w,h):null;
    s.comets=(t>=cues.detach && t<cues.crown+.5)?paths.map(p=>p.at(t)):null;

    // Keep the sky mesh camera-centred: rotations and zoom affect it, a
    // translation never drags a constellation across the Milky Way.
    chart.forEach((shape,i)=>{
      const lineInk=inks[i], selected=secret>i;
      const {nodes,links,entry}=shape;
      const flight=paths[i];
      const peel=range(flight.start,flight.start+2.05,t);
      const place=ray=>pos.copy(ray).multiplyScalar(111).add(camera.position);
      for(const [k,node] of nodes.entries()){
        const p=place(node.ray);
        const on=smooth(node.d*.91,node.d*.91+.09,wake);
        const twinkle=.85+.15*Math.sin(time*2.56+4.21*k);
        const strength=selected?1:steady;
        const stamp=Math.exp(-(((wake-.91*node.d-.055)/.063)**2))*on*traceGain;
        const lum=on*strength*(.76+flare*.51+.35*stamp+.13*pulse);
        const hue=selected?[1,.72,.33]:[.69,.83,1.];
        sprites3D.add(p,.0028,.48*twinkle,hue);
        if(on>0){
          const scale=unit*(.82+.47*seed(k+11))*(1+.48*flare+.51*stamp);
          sprites3D.add(p,.058*scale,lum*.41,lineInk);
          sprites3D.add(p,.028*scale,lum*twinkle,hue,1);
          sprites3D.add(p,.0068*scale,on*strength,[1,1,1]);
        }
      }
      for(const [index,{a,b,len}] of links.entries()){
        const left=range(a.d,a.d+len,wake),right=range(b.d,b.d+len,wake);
        if(left+right<=0)continue;
        const from=place(a.ray);
        end.copy(b.ray).multiplyScalar(111).add(camera.position);
        if(left+right>=1)segments.add(from,end);
        else{
          if(left>0)segments.add(from,mid.lerpVectors(from,end,left));
          if(right>0)segments.add(end,mid.lerpVectors(end,from,right));
        }
        // Dust loosens from a copy of the links. Keep their originals dimly
        // visible in the sky and restore them once the two lights rejoin.
        if(peel<=0 || peel>=1 || calm) continue;
        for(let k=0;k<28;k++){
          const key=371*index+k;
          const q=range(.32*seed(key+28),.72+.28*seed(key+93),peel);
          const part=Math.sin(Math.PI*q);
          if(part<.003)continue;
          mid.copy(a.ray).lerp(b.ray,seed(key)).normalize().multiplyScalar(111).add(camera.position);
          const near=flight.at(t-.27*seed(key+21),drift);
          mid.lerp(near,q*q*(3-2*q));
          mid.x+=part*1.46*Math.cos(key+7*q);
          mid.y+=part*(Math.sin(2*key+5*q)-1.7);
          sprites3D.add(mid,(.002+.0048*seed(key+6))*unit,.86*part,lineInk);
        }
      }
      if(!active)return;
      if(t<cues.awake+1.1){
        const at=(epoch,target)=>entry.getPoint(smooth(cues.points,cues.awake,epoch),target);
        stream(sprites3D,at,t,cues.points,cues.awake,i,unit,mobile?4:7,1-smooth(cues.awake,cues.awake+1.1,t),calm,true);
      }
      if(t>=flight.start) {
        stream(sprites3D,flight.at,t,flight.start,cues.crown,i,unit,mobile?7:12,
          smooth(flight.start,flight.start+.29,t)*(1-smooth(cues.crown,cues.crown+1.37,t)),calm,false);
      }
    });
    segments.finish((.72+.23*flare)*steady);
    sprites3D.finish();
  }
  return {update,group,pathsFor(aspect){prepare(aspect);return paths}};
}

