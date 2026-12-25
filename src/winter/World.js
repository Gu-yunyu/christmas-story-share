import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { cues, smooth } from './score.js';

const assets=import.meta.env.BASE_URL;
const commonVS = `
  varying vec2 vUv;
  varying vec3 world;
  void main(){
    vUv=uv;
    world=(modelMatrix*vec4(position,1.)).xyz;
    gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
  }`;

function skyDome(scene,images,uniforms) {
  const [sky,aurora,vapor,peaks]=images;
  for(const texture of images) {
    texture.wrapS=THREE.MirroredRepeatWrapping;
    texture.anisotropy=2;
  }
  // A sightline into the celestial sphere has no translation, only rotation.
  const dome=new THREE.Mesh(new THREE.SphereGeometry(119,64,36), new THREE.ShaderMaterial({
    uniforms:{...uniforms,stars:{value:sky},clouds:{value:vapor}},
    side:THREE.BackSide,depthWrite:false,
    vertexShader:`
      varying vec3 ray;
      void main(){
        ray=position;
        vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position=p.xyww;
      }`,
    fragmentShader:`
      uniform sampler2D stars,clouds;
      uniform float time;
      varying vec3 ray;
      float hash(vec2 p){
        vec3 q=fract(vec3(p.xyx)*vec3(.1123,.1099,.1731));
        q+=dot(q,q.zxy+19.19);
        return fract((q.x+q.y)*q.z);
      }
      void main(){
        vec3 d=normalize(ray);
        vec2 uv=vec2(atan(d.x,-d.z)*.63661977+.5,.47+1.79*asin(d.y));
        // Longitude spans two seamless mirrored repeats. Local derivatives
        // avoid a one-pixel mip seam when the camera crosses the meridian.
        vec2 dx=dFdx(uv),dy=dFdy(uv);
        dx.x-=4.*round(dx.x*.25);
        dy.x-=4.*round(dy.x*.25);
        vec3 col=textureGrad(stars,uv,dx,dy).rgb;
        col+=textureGrad(clouds,uv+vec2(time*.003,0.),dx,dy).rgb*.52;
        col=mix(col,vec3(.024,.04,.112),smoothstep(.845,1.02,uv.y));
        for(int i=0;i<2;i++){
          vec2 a=uv*vec2(225.,114.)*(1.+float(i)*.88);
          vec2 ij=floor(a);
          float k=hash(ij);
          vec2 p=fract(a)-.17-.66*vec2(hash(ij+2.),hash(ij+51.));
          float mag=pow(k,8.);
          float star=exp(-dot(p,p)*(125.-85.*mag));
          star+=.15*exp(-dot(p,p)*13.)*mag;
          float flash=.68+.31*cos(time*(.7+mag)+k*206.);
          if(k>.993) star+=.68*exp(-110.*min(abs(p.x),abs(p.y))-6.*length(p));
          col+=mix(vec3(.66,.86,1.),vec3(1.,.81,.65),hash(ij+17.))*star*flash*mag;
        }
        gl_FragColor=vec4(col,1.);
      }`
  }));
  dome.renderOrder=-20;
  dome.frustumCulled=false;
  scene.add(dome);

  const curtain=new THREE.Mesh(new THREE.CylinderGeometry(90,90,58,128,9,true),
    new THREE.ShaderMaterial({
      uniforms:{...uniforms,veil:{value:aurora}}, side:THREE.BackSide,
      vertexShader:commonVS, depthWrite:false,
      fragmentShader:`
        uniform sampler2D veil;
        uniform float time,wake,light,aurora;
        varying vec2 vUv;
        varying vec3 world;
        void main(){
          vec2 uv=vec2((vUv.x-.5)*4.+.45,vUv.y);
          float a=world.x*.054+world.z*.031;
          uv.x+=.046*sin(.14*time+a)+.032*sin(uv.y*6.+time*.24);
          uv.y+=.039*sin(a*2.+.17*time)+.018*sin(time*.29-a*3.);
          vec3 rays=texture2D(veil,uv).rgb;
          rays*=.49+wake*.022+light*.095+aurora*.54+.12*sin(a*4.+time*.35);
          rays*=smoothstep(0.,.14,vUv.y)*(1.-smoothstep(.92,1.,vUv.y));
          gl_FragColor=vec4(rays,1.);
        }`,
      blending:THREE.AdditiveBlending,transparent:true,
    }));
  curtain.position.y=5.4;
  curtain.renderOrder=-18;
  scene.add(curtain);

  // The two ridges have different radii and different azimuths. The skyline
  // shifts against the stars and the closer foothills hide the horizon.
  for(let i=0;i<2;i++){
    const r=i?68:83;
    const cylinder = new THREE.CylinderGeometry(r,r,1,256,5,true);
    const pos=cylinder.attributes.position;
    for(let j=0;j<pos.count;j++){
      const a=Math.atan2(pos.getX(j),pos.getZ(j));
      const height=(i?32:31)+2*Math.sin(a*3)+1.3*Math.cos(a*6);
      pos.setY(j,(pos.getY(j)+.5)*height-(i?3.1:4.5));
    }
    const mountain=new THREE.Mesh(cylinder,new THREE.ShaderMaterial({
      side:THREE.BackSide,vertexShader:commonVS,uniforms:{rangeMap:{value:peaks},layer:{value:i}},
      fragmentShader:`
        uniform sampler2D rangeMap;
        uniform float layer;
        varying vec2 vUv;
        varying vec3 world;
        void main(){
          vec2 uv=vec2((vUv.x-.5)*4.+.50+.082*(1.-layer),vUv.y);
          vec4 hills=texture2D(rangeMap,uv);
          if(hills.a<.35)discard;
          vec3 far=mix(hills.rgb,vec3(.37,.32,.51),.52);
          vec3 col=mix(far,hills.rgb,layer);
          col=mix(col,vec3(.64,.52,.72),.16*exp(-abs(world.y-7.2)*.51));
          gl_FragColor=vec4(col,1.);
        }`
    }));
    scene.add(mountain);
  }
}

function lake(scene,mobile,uniforms){
  const water=new Reflector(new THREE.PlaneGeometry(64,64),{
    textureWidth:mobile?512:864,textureHeight:mobile?336:518,multisample:0,
    shader:{
      name:'Lake',
      uniforms:{tDiffuse:{value:null},textureMatrix:{value:null},color:{value:null}},
      vertexShader:`
        uniform mat4 textureMatrix;
        varying vec4 mirror;
        varying vec3 point;
        void main(){
          mirror=textureMatrix*vec4(position,1.);
          point=(modelMatrix*vec4(position,1.)).xyz;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader:`
        uniform sampler2D tDiffuse;
        uniform float time,wave,light,pulse,aurora;
        varying vec4 mirror;
        varying vec3 point;
        float hash(vec2 p){
          vec3 v=fract(p.xyx*vec3(.1049,.1177,.1663));
          v+=dot(v,v.zxy+33.17);
          return fract((v.x+v.y)*v.z);
        }
        float noise(vec2 p){
          vec2 i=floor(p),f=fract(p);
          f=f*f*(3.-2.*f);
          return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
        }
        void main(){
          vec2 uv=mirror.xy/mirror.w;
          vec2 p=point.xz;
          float r=length(p);
          float eyeDist=length(cameraPosition-point);
          float height=clamp(10./eyeDist,.3,1.7);
          vec2 wind=vec2(time*.29,-time*.55);
          float v=noise(p*vec2(1.6,10.)+wind);
          float n=noise(p*vec2(3.4,17.)-wind*1.28);
          float crest=r-wave*13.;
          float ring=(1.-wave)*smoothstep(0.,.2,wave)*exp(-abs(crest)*.81)*sin(crest*11.);
          float ripple=(v-.5)*.038+(n-.5)*.025+.004*sin(p.y*7.7+p.x*2.3-time)+.025*ring;
          uv+=height*vec2(.27*ripple,ripple);
          vec2 b=vec2(.0014,.0027)*height;
          vec3 refl=texture2D(tDiffuse,uv).rgb*.52+.24*(texture2D(tDiffuse,uv+b).rgb+texture2D(tDiffuse,uv-b).rgb);
          float spec=pow(max(0.,n*v),5.);
          float under=noise(1.73*p+vec2(ripple*4.,time*.14));
          vec3 base=mix(vec3(.043,.084,.19),vec3(.12,.19,.32),under*.47+v*.22);
          vec3 col=mix(base,refl,clamp(.73-.31*height+.15*n,.38,.8));
          col*=vec3(.88,.90,1.);
          col+=vec3(.23,.132,.071)*smoothstep(.52,.91,refl.r);
          col+=vec3(.98,.69,.74)*max(0.,ring)*.65;
          col+=vec3(1.,.4,.36)*light*(.11+.15*spec+.06*pulse)*exp(-.5*abs(p.x)-.12*abs(p.y-4.));
          float reflectedGlow=exp(-.34*abs(p.x)-.11*abs(p.y-6.));
          col+=vec3(1.,.57,.27)*aurora*(.095+.32*spec)*reflectedGlow;
          col+=spec*vec3(.44,.46,.62);
          gl_FragColor=vec4(col,1.);
        }`
    }
  });
  water.name='Winter lake';
  water.rotation.x=-Math.PI/2;
  water.position.y=-.23;
  water.getRenderTarget().texture.type=THREE.UnsignedByteType;
  Object.assign(water.material.uniforms,uniforms);
  scene.add(water);
  return water;
}

function snowfall(scene,count,uniforms) {
  // Reserve a second layer for the voice snowstorm without another draw call.
  const points=new Float32Array(2*count*3);
  for(let i=0;i<points.length;i++)points[i]=(Math.random()-.5)*(i%3===1?21:52);
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.BufferAttribute(points,3));
  const snow=new THREE.Points(geo,new THREE.ShaderMaterial({
    uniforms:{...uniforms},transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    vertexShader:`
      uniform float time,viewH,lift,rush,macro,extraSnow;
      varying float amp,blur;
      void main(){
        float seed=fract(position.x*32.12+position.y*14.42);
        vec3 p=position;
        p.y=mod(p.y-time*(.31+.41*seed)+lift*(1.+1.4*seed),21.)-.28;
        p.x+=.36*sin(.65*time+seed*178.)+.13*sin(p.y*2.22+time);
        vec4 v=modelViewMatrix*vec4(p,1.);
        float z=max(.1,-v.z);
        blur=1.-smoothstep(.4,4.,z);
        float r=(.026+seed*.028)*(1.+blur*.62)*(1.+1.48*extraSnow);
        amp=(.23+.26*sin(seed*82.+time*1.61)+.24*extraSnow)*(1.-blur*.53)*(1.-macro)*smoothstep(.24,1.8,z);
        gl_PointSize=clamp(viewH*r/z*(1.+rush*blur),1.5,52.);
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader:`
      varying float amp,blur;
      void main(){
        float d=length(gl_PointCoord-.5)*2.;
        float edge=1.-smoothstep(.22-.2*blur,.77+.23*blur,d);
        gl_FragColor=vec4(.85,.87,1.,amp*edge);
      }`,
  }));
  snow.frustumCulled=false;
  snow.renderOrder=8;
  scene.add(snow);
  return snow;
}

export async function createWorld(scene,mobile){
  const loader=new THREE.TextureLoader();
  const images=await Promise.all(['winter/sky','winter/aurora','winter/vapor','valley/alps']
    .map(file=>loader.loadAsync(assets+file+'.webp')));
  const uniforms=Object.fromEntries(['time','wave','light','pulse','viewH','lift','rush','macro','wake','aurora','extraSnow'].map(k=>[k,{value:0}]));
  skyDome(scene,images,uniforms);
  const water=lake(scene,mobile,uniforms);
  const count=mobile?7200:15300;
  const flakes=snowfall(scene,count,uniforms);
  return {water,flakes,update(s,lens,h){
    uniforms.extraSnow.value=s.extraSnow??0;
    flakes.geometry.setDrawRange(0,count+Math.round(count*uniforms.extraSnow.value));
    for(const k of ['time','wave','light','pulse','wake','aurora'])uniforms[k].value=s[k];
    uniforms.viewH.value=h;
    uniforms.lift.value=s.growth;
    uniforms.rush.value=smooth(31,35,s.t)*(1-smooth(37,39,s.t));
    uniforms.macro.value=lens.macro;
    flakes.visible=lens.macro<.99;
    // Keep the lake reflected until the glass occupies the whole view.
    water.visible=s.t<cues.glass-.55 || s.t>=cues.scatter;
  }};
}
