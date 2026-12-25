import * as THREE from 'three';
import { smooth, cues } from './score.js';
import { relightGLSL } from './fir/Relight.js';

const V = THREE.Vector3;
const globeVertex = `
  varying vec3 point, normalW;
  void main() {
    vec4 p=modelMatrix*vec4(position,1.);
    point=p.xyz;
    normalW=mat3(modelMatrix)*normal;
    gl_Position=projectionMatrix*viewMatrix*p;
  }`;

const globeFragment = `
  ${relightGLSL}
  uniform float time, pulse, reveal, entry, flare, hasEnv;
  uniform vec2 crop;
  uniform sampler2D portrait;
  uniform samplerCube surroundings;
  varying vec3 normalW, point;

  float sparkle(vec2 p, float scale) {
    vec2 cell=floor(p*scale);
    vec2 seed=fract(sin(vec2(dot(cell,vec2(26.71,3.91)),dot(cell,vec2(4.115,55.1))))*1933.2);
    float d=length(fract(p*scale)-.23-.54*seed);
    return exp(-d*d*106.)*pow(seed.x,5.)*(.6+.4*sin(seed.y*10.+time*2.7));
  }
  float gloss(vec3 r, vec3 key, float power) {
    return pow(max(0.,dot(r,normalize(key))),power);
  }
  void main() {
    vec3 n=normalize(normalW), v=normalize(cameraPosition-point);
    vec3 reflected=reflect(-v,n);
    float facing=clamp(dot(n,v),0.,1.);
    float edge=1.-facing;
    float fresnel=.042+.958*pow(edge,3.1);
    float ripples=sin(n.y*18.+time*3.)*sin(n.x*12.-time*2.4);
    vec3 refracted=refract(-v,n,1./(1.49+.085*entry*ripples));
    vec3 environment=mix(vec3(.23,.18,.33),textureCube(surroundings,reflected).rgb,hasEnv);
    vec3 transmitted=mix(vec3(.22,.1,.24),textureCube(surroundings,refracted).rgb,hasEnv);
    vec3 shell=vec3(.08,.055,.132)+.36*transmitted*vec3(1.,.68,.90);
    shell+=vec3(.44,.108,.22)*max(0.,.66-n.y*.64);
    shell+=vec3(.44,.28,.57)*pow(max(0.,n.y),1.6);
    // Direct rays through the glass to an image plane behind the front surface.
    vec2 p=n.xy+refracted.xy*(.35+.04*entry);
    vec2 uv=.5+crop*(p*(.69+.08*edge)+.006*entry*ripples);
    vec2 dispersion=(.003+.012*entry)*p*edge;
    vec3 memory=texture2D(portrait,uv).rgb;
    memory.r=texture2D(portrait,uv+dispersion).r;
    memory.b=texture2D(portrait,uv-dispersion).b;
    float lens=smoothstep(.06,.57,facing)*smoothstep(-.11,.66,n.z);
    float dissolve=smoothstep(0.,.75,reveal*1.62-.68*length(p));
    vec3 glass=mix(shell,memory,lens*dissolve);
    glass+=environment*(.12+.48*edge)*(1.-reveal*.78*lens);
    glass=mix(glass,environment*.65+vec3(.43,.35,.39),fresnel);
    float caustic=exp(-pow(abs(facing-.36)*17.,2.));
    float polar=atan(n.y,n.x);
    glass+=caustic*vec3(.65,.34,.26)*(.82+.18*sin(polar*8.+time*.69));
    glass+=vec3(.84,.52,.57)*edge*edge;
    vec3 lamp=vec3(-.69,.68,.24);
    float key=gloss(reflected,lamp,170.)+.21*gloss(reflected,lamp,18.);
    glass+=key*vec3(1.,.87,.81)*(1.+flare*2.);
    glass+=gloss(reflected,vec3(.94,.22,-.26),57.)*vec3(1.,.61,.32);
    glass+=gloss(reflected,vec3(-.42,-.85,-.17),63.)*vec3(.36,.31,.9);
    glass+=sparkle(n.xy+time*vec2(.017,-.05),16.)*vec3(.94,.76,.51)*(.72-.4*reveal);
    glass+=pulse*vec3(.037,.023,.021)+flare*vec3(.19,.14,.1);
    // A single comet runs round the grazing-angle caustic, never in screen space.
    float angle=entry*8.32-2.62;
    float lag=mod(angle-polar+6.283185,6.283185);
    float d=(facing-.435-.028*sin(3.*polar+time))*10.;
    float span=smoothstep(0.,.08,entry)-smoothstep(.88,1.,entry);
    float head=length(vec2(d*.4,atan(sin(angle-polar),cos(angle-polar))*3.5));
    float tail=exp(-lag*1.54-d*d);
    glass=mix(glass,vec3(1.,.66,.19),tail*span);
    glass+=vec3(1.,.82,.32)*(1.6*exp(-head*head*17.)+.28*tail)*span;
    gl_FragColor=vec4(relitSurface(glass,point),1.);
  }`;

export function crystalBall(image, shared) {
  const group = new THREE.Group();
  group.name='MemoryCrystal';
  group.position.set(0,4.2,1.96);
  group.userData.radius=.39;
  const source=image?.isTexture ? image.image : image;
  const portrait=source ? new THREE.Texture(source) : null;
  if(portrait) portrait.needsUpdate=true;
  const ratio=source ? source.width/source.height : 1;
  const uniforms={
    ...shared, portrait:{value:portrait},
    crop:{value:new THREE.Vector2(Math.min(1,1/ratio),Math.min(1,ratio))},
    surroundings:{value:null},hasEnv:{value:0},
    flare:{value:0},reveal:{value:0},entry:{value:0},
  };
  const shell=new THREE.Mesh(new THREE.SphereGeometry(.39,84,60),
    new THREE.ShaderMaterial({uniforms,vertexShader:globeVertex,fragmentShader:globeFragment}));
  group.add(shell);
  group.userData.lens=uniforms;
  return group;
}

function softLight() {
  const c=document.createElement('canvas');
  c.width=c.height=128;
  const ctx=c.getContext('2d');
  const gradient=ctx.createRadialGradient(64,64,0,64,64,64);
  gradient.addColorStop(0,'#ffffff');
  gradient.addColorStop(.066,'#ffefcaed');
  gradient.addColorStop(.22,'#ffbd6d75');
  gradient.addColorStop(.6,'#ff88561a');
  gradient.addColorStop(1,'#ff9a6400');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,128,128);
  ctx.translate(64,64);
  ctx.fillStyle='#fffbdc';
  for(let i=0;i<4;i++){
    ctx.rotate(Math.PI*.5);
    ctx.beginPath();ctx.moveTo(-7,0);ctx.quadraticCurveTo(-2,3,0,64);
    ctx.quadraticCurveTo(2,3,7,0);ctx.fill();
  }
  const texture=new THREE.CanvasTexture(c);
  texture.colorSpace=THREE.SRGBColorSpace;
  return texture;
}

// Geometry lives at two different world depths. A branch consists of an
// arched spine, lateral shoots, and individually tapered three-dimensional needles.
function crossingBranches(group,mobile,side) {
  let seed=7812+side;
  function rand() {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  }
  const positions=[],colors=[];
  const palettes=[[.14,.14,.24],[.21,.28,.4],[.32,.41,.57],[.58,.64,.81],[.79,.78,.91],[.98,.92,.96]];
  const up=new V(0,1,0),forward=new V(0,0,1);
  const left=new V(), right=new V();
  function taper(a,b,w,shade,lit) {
    left.subVectors(b,a).cross(forward).normalize().multiplyScalar(w);
    right.copy(a).sub(left); left.add(a);
    positions.push(left.x,left.y,left.z, right.x,right.y,right.z,b.x,b.y,b.z);
    colors.push(...palettes[shade],...palettes[shade],...palettes[lit]);
  }
  function shoot(origin,tip,scale) {
    const dir=tip.clone().sub(origin).normalize();
    const u=dir.clone().cross(forward).normalize(),v=u.clone().cross(dir).normalize();
    taper(origin,tip,.009*scale,0,2);
    const a=new V(),b=new V();
    const count=mobile?48:85;
    for(let j=0;j<count;j++){
      const t=rand(),angle=2.39996*j;
      a.lerpVectors(origin,tip,t);
      const len=(.024+.046*rand())*scale*(1.-.41*t);
      b.copy(a).addScaledVector(dir,len*.72).addScaledVector(u,len*Math.sin(angle)).addScaledVector(v,len*Math.cos(angle));
      const snow=rand()<.26+Math.max(0,b.y-a.y)*7;
      const dark=1+(rand()>.64?1:0)+(snow?1:0);
      taper(a,b,(.0022+.0025*rand())*scale,dark,snow?5:dark+1);
    }
  }
  function limb(end,depth,tilt,strength) {
    const path=new THREE.CatmullRomCurve3([
      new V(side*1.12,4.1+tilt*2.7,1.02),new V(side*1.91,4.2+tilt*2.6,depth-1.2),
      new V(side*1.56,end.y+tilt*.67,depth-.24),end,
    ]);
    let a=path.getPoint(0);
    for(let i=1;i<=50;i++){
      const u=i/50,p=path.getPoint(u),d=path.getTangent(u);
      taper(a,p,.019*strength*(1-u*.58),0,1);
      taper(p,a,.018*strength*(1-u*.58),1,0);
      a=p;
      const len=(.22+.11*rand())*strength*(1-.42*u);
      for(let j=0;j<3;j++) {
        const angle=i*2.39+j*2.09;
        const end=p.clone().addScaledVector(d,len*.7)
          .addScaledVector(up,len*(Math.sin(angle)-.21)).addScaledVector(forward,len*Math.cos(angle));
        shoot(p,end,strength);
      }
    }
  }
  if(side===-1){
    limb(new V(-.72,4.48,4.85),4.85,.46,.97);
    limb(new V(-.275,4.005,4.17),4.17,-.33,.85);
  }else{
    limb(new V(.16,4.01,4.79),4.79,-.39,1);
    limb(new V(.25,4.41,4.16),4.16,.38,.83);
  }

  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  const mat=new THREE.ShaderMaterial({
    side:THREE.DoubleSide,vertexColors:true,uniforms:{clock:{value:0}},
    vertexShader:`
    varying vec3 tint;
    uniform float clock;
    void main(){
      vec3 p=position;
      p.y+=.007*sin(2.*p.x+clock*1.6);
      float warmth=.5+.5*cos(p.x*7.+p.z*2.);
      tint=color*mix(vec3(.89,.94,1.02),vec3(1.16,.91,.8),warmth);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }`,
    fragmentShader:`varying vec3 tint;void main(){gl_FragColor=vec4(tint,1.);}`,
  });
  group.add(new THREE.Mesh(geo,mat));
  return mat.uniforms.clock;
}

function accents(group,mobile,side){
  const lampPoints=[],lampColors=[],lampSize=[];
  const brass=new THREE.MeshBasicMaterial({color:0xd89b67});
  function bulb(p,size) {
    lampPoints.push(p.x,p.y,p.z+.008);
    lampColors.push(1,.59+.17*Math.sin(p.x*32),.29+.29*Math.cos(p.y*8));
    lampSize.push(size);
  }
  function festoon(anchors,step,size){
    if(Math.sign(anchors[0][0])!==side)return;
    const curve=new THREE.CatmullRomCurve3(anchors.map(a=>new V(...a)));
    group.add(new THREE.Mesh(new THREE.TubeGeometry(curve,52,.0028,5,false),brass));
    const count=Math.round(curve.getLength()/step);
    for(let i=0;i<count;i++)bulb(curve.getPointAt(i/count),size*(1+.18*Math.sin(8.6*i)));
  }
  festoon([[-2.13,4.75,4.28],[-1.58,4.36,4.81],[-1.11,4.52,4.88],[-.83,4.51,4.84]],.085,.13);
  festoon([[1.97,3.98,4.11],[1.21,3.86,4.52],[.71,3.79,4.71],[.26,4.02,4.85]],.086,.14);
  festoon([[.31,4.46,4.18],[.63,4.33,4.23],[1.04,4.4,4.05],[1.57,4.78,3.8]],.072,.125);
  festoon([[-1.45,3.82,3.94],[-.82,3.77,4.2],[-.52,3.87,4.24],[-.28,4.04,4.17]],.093,.128);
  // The last few lamps sit behind the shell, remaining visible as soft
  // golden beads after the camera has already passed the closer branches.
  for(let i=0;i<28;i++){
    const a=i*2.39996, r=.62+.44*Math.abs(Math.sin(32.83*i));
    if((i%2?1:-1)!==side)continue;
    bulb(new V(r*Math.sin(a),4.17+.77*r*Math.cos(a),1.61+.19*Math.sin(i*9)),.079+i%4*.018);
  }
  const lampGeo=new THREE.BufferGeometry();
  lampGeo.setAttribute('position',new THREE.Float32BufferAttribute(lampPoints,3));
  lampGeo.setAttribute('hue',new THREE.Float32BufferAttribute(lampColors,3));
  lampGeo.setAttribute('diameter',new THREE.Float32BufferAttribute(lampSize,1));
  const lampMat=new THREE.ShaderMaterial({
    transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,
    uniforms:{res:{value:800},clock:{value:0},macro:{value:0},behind:{value:0}},
    vertexShader:`
      uniform float res,clock,macro,behind;
      attribute vec3 hue;
      attribute float diameter;
      varying vec3 tint;
      varying float disc;
      void main(){
        vec4 mv=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*mv;
        disc=macro*(1.-step(2.,position.z));
        float on=position.z>2.?1.:behind;
        tint=hue*(.96+.11*sin(3.*clock+position.x*72.))*on;
        gl_PointSize=clamp(diameter*res*.5*projectionMatrix[1][1]/max(.06,-mv.z),2.,140.);
      }`,
    fragmentShader:`
      varying vec3 tint;
      varying float disc;
      void main(){
        float r=length(gl_PointCoord*2.-1.);
        if(r>=1.)discard;
        float l=1.-smoothstep(.12,.16,r)+.8*pow(1.-r,3.);
        float circle=(1.-smoothstep(.48,.57,r))*(.47+.22*smoothstep(.35,.49,r));
        gl_FragColor=vec4(tint*(1.+vec3(.1,.31,.6)*(1.-smoothstep(.02,.13,r))),mix(l,circle,disc));
      }`,
  });
  const lamps=new THREE.Points(lampGeo,lampMat);
  const size=new THREE.Vector2();
  lamps.onBeforeRender=renderer=>{lampMat.uniforms.res.value=renderer.getDrawingBufferSize(size).y};
  group.add(lamps);

  function bobble(x,y,z,r,gold) {
    const ornament=new THREE.Mesh(new THREE.SphereGeometry(r,mobile?18:32,18),new THREE.ShaderMaterial({
      uniforms:{enamel:{value:gold?new V(.94,.52,.18):new V(.86,.164,.36)}},
      vertexShader:globeVertex,
      fragmentShader:`
        varying vec3 normalW,point;
        uniform vec3 enamel;
        void main(){
          vec3 n=normalize(normalW);
          vec3 v=normalize(cameraPosition-point),r=reflect(-v,n);
          float edge=pow(1.-clamp(dot(n,v),0.,1.),2.8);
          float glint=pow(max(0.,dot(r,normalize(vec3(-.6,.6,.2)))),52.);
          float band=1.-smoothstep(.025,.037,abs(abs(n.y)-.21));
          vec3 tint=mix(enamel,vec3(1.,.74,.35),band);
          tint*=.4+.43*smoothstep(-.4,.65,r.y)+.3*pow(abs(r.x),5.);
          gl_FragColor=vec4(tint+glint+edge*vec3(1.,.68,.57),1.);
        }`,
    }));
    ornament.position.set(x,y,z);
    const cap=new THREE.Mesh(new THREE.CylinderGeometry(r*.22,r*.24,r*.19,12),brass);
    cap.position.set(x,y+r,z);
    const wire=new THREE.Mesh(new THREE.CylinderGeometry(.002,.002,.26,5),brass);
    wire.position.set(x,y+r+.13,z);
    group.add(ornament,cap,wire);
  }
  if(side===-1) bobble(-1.03,4.24,4.84,.125,false);
  else bobble(.396,4.14,4.16,.098,true);
  return lampMat.uniforms;
}

export function createPassage(scene,{crystal,mobile=false}) {
  const passage=new THREE.Group();
  passage.name='Frosted passage';
  const boughs=[-1,1].map(side=>{
    const branch=new THREE.Group();
    passage.add(branch);
    const wind=crossingBranches(branch,mobile,side);
    const lamps=accents(branch,mobile,side);
    return {side,branch,wind,lamps};
  });
  passage.visible=false;
  scene.add(passage);

  const flare=new THREE.Sprite(new THREE.SpriteMaterial({
    map:softLight(),transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,
  }));
  flare.position.set(-.203,.193,.322);
  flare.visible=false;
  const comet=flare.clone();
  comet.material=flare.material.clone();
  comet.material.color.set(0xffd686);
  crystal.add(flare,comet);
  const lens=crystal.userData.lens;

  return {
    group:passage,
    update({t,time}){
      const discovery=Math.exp(-((t-30.81)**2)/.135);
      flare.visible=discovery>.004;
      flare.material.opacity=discovery;
      flare.scale.setScalar(.26+1.16*discovery);
      lens.flare.value=discovery;
      lens.reveal.value=smooth(38.7,41.31,t)*(1-smooth(cues.glass+1,cues.glass+2,t));
      lens.entry.value=smooth(42,cues.glass,t)*(1-smooth(cues.glass+1,cues.glass+2,t));
      const angle=lens.entry.value*8.32-2.62;
      // The point and the surface trail share the same viewing angle.
      // Shift the head over the front hemisphere as the entrance pupil moves.
      const arc=smooth(42,43.75,t);
      const cosTheta=.626+.194*arc;
      const centre=.39*Math.sqrt(1-cosTheta*cosTheta);
      const z=.39*cosTheta+.016;
      comet.visible=t>42 && t<43.92;
      comet.position.set(centre*Math.cos(angle),centre*Math.sin(angle),z);
      comet.material.opacity=smooth(42,42.19,t)*(1-smooth(43.61,43.92,t));
      comet.scale.setScalar(.177+.014*Math.sin(time*23));
      lens.hasEnv.value=scene.environment?.isCubeTexture ? 1:0;
      lens.surroundings.value=lens.hasEnv.value?scene.environment:null;
      // Dampen the hanging motion while the lens closes in on the surface.
      if(t>35 && t<cues.glass+1) crystal.position.y=4.2+.019*Math.sin(time*.8)*(1-smooth(35,39,t));
      passage.visible=t>35.14 && t<cues.glass+.3;
      if(!passage.visible)return;
      // Start beyond the travelling camera's field of view. The tips
      // enter from opposite corners and the camera moves between them.
      for(const {branch,side,wind,lamps} of boughs) {
        wind.value=lamps.clock.value=time;
        lamps.macro.value=smooth(38.4,40.2,t);
        lamps.behind.value=smooth(36.4,37.8,t);
        branch.position.x=side*5.96*(1-smooth(35.14,36.34+side*.14,t))**2;
        branch.position.y=.009*Math.sin(1.1*time+side);
      }
    },
  };
}
