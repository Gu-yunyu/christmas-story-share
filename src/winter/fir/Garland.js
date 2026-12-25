import * as THREE from 'three';
import { relightGLSL } from './Relight.js';

const tau=Math.PI*2;
export function garland({group,radius,uniforms,random,spark}) {
  const pos=[], path=[], index=[];
  const steps=630;
  const point=new THREE.Vector3();
  let interval=0;
  for(let i=0;i<=steps;i++){
    const t=i/steps;
    const a=t*tau*4.45+.55;
    const y=.87+t*6.66+.11*Math.sin(3*a+1.3)+.06*Math.sin(6*a+.13);
    const r=radius(y)+.067+.041*Math.sin(7*a);
    const s=Math.sin(a),c=Math.cos(a);
    const current=new THREE.Vector3(r*s,y,r*c);
    if(i>0)interval+=point.distanceTo(current);
    point.copy(current);
    const twist=.76*Math.sin(7*a);
    const w=(.063-.027*t)*(1+.23*Math.sin(5*a));
    for(let j=0;j<3;j++){
      const sign=j-1;
      const z=r+sign*w*twist+.013*(1-Math.abs(sign));
      pos.push(s*z,y+sign*w,c*z);
      path.push(t,sign);
      if(i<steps && j<2) {
        const k=i*3+j;
        index.push(k,k+3,k+1,k+3,k+4,k+1);
      }
    }
    if(interval>.122){
      interval=0;
      const h=y-.13-.105*Math.sin(3*a+.12);
      const d=radius(h)+.11;
      if(Math.hypot(d*s,h-4.2,d*c-1.96)>.47)
        spark(d*s,h,d*c,.29+.27*random(),random(),1);
    }
    if(i%2===0){
      spark(s*(r+.02),y+.05,c*(r+.02),.15+.28*random(),random(),0);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('path',new THREE.Float32BufferAttribute(path,2));
  g.setIndex(index);
  group.add(new THREE.Mesh(g,new THREE.ShaderMaterial({
    side:THREE.DoubleSide,uniforms,
    vertexShader:`
    uniform float time,growth;
    attribute vec2 path;
    varying vec3 point;
    varying vec2 curve;
    varying float reveal;
    void main(){
      curve=path;
      vec3 p=position;
      p.y+=.025*sin(time*1.4+path.x*80.);
      reveal=smoothstep(0.,.45,growth*8.6-p.y);
      point=(modelMatrix*vec4(p,1.)).xyz;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }`,
    fragmentShader:`
    uniform float time,pulse;
    ${relightGLSL}
    varying vec3 point;
    varying vec2 curve;
    varying float reveal;
    void main(){
      if(reveal<.23)discard;
      float edge=smoothstep(.70,.91,abs(curve.y));
      float sheen=.5+.5*sin(curve.x*157.-time*1.1+curve.y*1.95);
      float flare=pow(.5+.5*cos(curve.x*31.4-time*2.7),13.);
      vec3 silk=mix(vec3(.77,.16,.32),vec3(1.,.76,.81),sheen);
      vec3 gold=vec3(1.,.79,.39)+.18*sheen;
      vec3 lit=mix(silk,gold,edge)+vec3(1.,.78,.38)*(flare*.61+pulse*.14+1.-reveal);
      gl_FragColor=vec4(relitSurface(lit,point),1.);
    }`,
  })));
}

// One buffer for the coloured bulbs, snow glints, and the gathering stardust.
export function lights({group, uniforms, mobile, radius, random, points}) {
  const positions=[],spec=[];
  for(let i=0;i<(mobile?1200:3200);i++){
    const y=.33+7.5*random(),a=random()*tau, r=radius(y)+.15+random()*.39;
    points.push([Math.sin(a)*r,y,Math.cos(a)*r,.045+random()*.14,random(),3]);
  }
  for(const [x,y,z,size,phase,kind] of points){
    positions.push(x,y,z);
    spec.push(size,phase,kind);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('spec',new THREE.Float32BufferAttribute(spec,3));
  const viewHeight={value:900};
  const mat=new THREE.ShaderMaterial({
    uniforms:{...uniforms,viewHeight},
    transparent:true,depthWrite:false,
    vertexShader:`
    uniform float time,growth,pulse,viewHeight;
    ${relightGLSL}
    uniform vec3 u_palette[5];
    attribute vec3 spec;
    varying vec3 tint;
    varying float amp,kind;
    void main(){
      kind=spec.z;
      float f=spec.y;
      vec3 p=position;
      float arrival=growth*8.95-p.y;
      float show=smoothstep(-.28,.55,arrival);
      float drift=1.-smoothstep(-.08,1.,arrival);
      float seed=f*6.283;
      if(kind>2.5){
        float a=time*(.11+.21*f)+seed+drift*2.;
        p.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*p.xz;
        p.y+=.21*sin(time*1.2+seed);
      }
      p.xz+=drift*vec2(cos(seed+time),sin(seed+time))*(.66+1.46*f);
      p.y+=.22*sin(time*3.+seed)*drift;
      vec4 mv=modelViewMatrix*vec4(p,1.);
      float distanceToEye=-mv.z;
      float w=.5+.5*sin(time*(1.3+f*3.)+seed*6.);
      float glimmer=pow(w,6.);
      float intensity=.4+.49*glimmer+.35*pulse;
      float scale=kind<.5 ? .89+glimmer : 1.+.28*w;
      float projected=spec.x*viewHeight*.5*projectionMatrix[1][1]/max(.18,distanceToEye);
      gl_PointSize=clamp(projected*scale,2.,125.);
      gl_Position=projectionMatrix*mv;
      amp=show*intensity*(1.+1.45*drift)*smoothstep(.1,1.5,distanceToEye);
      if(kind>2.5)amp*=.23+.5*glimmer;
      if(kind>.5 && kind<1.5)amp+=.34*show;
      // Preserve the moving light ribbons but soften stray glints at eye level.
      if(p.z>1.76){
        vec2 offset=(vec2(abs(p.x),p.y)-vec2(.78,3.94))/vec2(.19,.18);
        amp*=mix(.07,1.,smoothstep(.25,1.,dot(offset,offset)));
      }
      if(show<=.001)gl_Position=vec4(3.,3.,3.,1.);
      vec3 pal=u_palette[int(floor(f*4.999))];
      tint=normalize(pal)*1.28;
      if(kind>.5 && kind<1.5)tint=f>.44?vec3(1.,.42,.64):vec3(1.,.71,.29);
      if(relight<1.){
        vec4 light=returnLight((modelMatrix*vec4(p,1.)).xyz);
        float glint=max(light.r,light.b);
        amp*=.15+.85*light.a+.79*glint;
        gl_PointSize*=1.+.43*glint;
        tint+=.57*light.rgb;
      }
    }`,
    fragmentShader:`
    varying vec3 tint;
    varying float amp,kind;
    void main(){
      vec2 p=gl_PointCoord*2.-1.;
      float d=length(p);
      float glow=max(0.,1.-d);
      float bulb=1.-smoothstep(.092,.17,d);
      float rays=pow(max(0.,1.-min(abs(p.x),abs(p.y))*21.),3.)*glow;
      float a=bulb+.54*pow(glow,3.);
      if(kind>1.5 && kind<2.5)a+=rays*.91;
      if(kind<.5 || kind>2.5)a+=1.-smoothstep(.11,.32,d);
      if(a*amp<.006)discard;
      gl_FragColor=vec4(tint+bulb*vec3(.33,.41,.53),min(1.,a*amp));
    }`,
  });
  const particles=new THREE.Points(g,mat);
  const size=new THREE.Vector2();
  particles.onBeforeRender=(renderer)=>{ viewHeight.value=renderer.getDrawingBufferSize(size).y; };
  particles.frustumCulled=false;
  particles.renderOrder=2;
  group.add(particles);
}

