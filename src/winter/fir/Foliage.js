import * as THREE from 'three';
import { relightGLSL } from './Relight.js';
import { mounts, hookPosition } from './FigureLayout.js';

// A spray is drawn just once, then wrapped over curved boughs in several planes.
// Individual frosted needles make the silhouette break up at every viewing angle.
function sprayTexture(random) {
  const c = document.createElement('canvas');
  c.width = c.height = 768;
  const g = c.getContext('2d');
  const ink = ['#26304a', '#516184', '#8294bb', '#acbee2', '#e4e7f8', '#fff7fa'];
  g.lineCap = 'round';
  function needle(x,y,dx,dy,w,col) {
    g.strokeStyle = col;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x,y);
    g.lineTo(x+dx,y+dy);
    g.stroke();
  }
  function spray(x,y,a,l,size) {
    const dx = Math.cos(a)*l, dy = Math.sin(a)*l;
    const u = Math.cos(a), v = Math.sin(a);
    needle(x,y,dx,dy,6*size,ink[0]);
    const amount = Math.floor(l/1.3);
    for (let pass=0;pass<4;pass++) {
      for(let i=0;i<amount;i++) {
        const t = random();
        const sy = (pass-1.5)*size*3;
        const tilt = (i%2 ? 1 : -1)*(.2+random()*.89);
        const length = (10+random()*32)*size*(1-.48*t);
        const col = ink[pass + (random()>.32 ? 1 : 0) + (random()>.68 ? 1 : 0)];
        needle(x+dx*t+sy*v,y+dy*t-sy*u,Math.cos(a+tilt)*length,Math.sin(a+tilt)*length,1.4+random()*2.9,col);
      }
    }
    // Break snow caps into tiny irregular clusters rather than continuous stripes.
    for (let i=0;i<l*.48;i++) {
      const t=random(), f=Math.cos(t*21)*3;
      const w = size*(2+random()*5);
      g.fillStyle = i>l*.25 ? ink[5] : ink[4];
      g.beginPath();
      g.arc(x+dx*t+random()*11-5,y+dy*t+random()*13-10+f,w,0,Math.PI*2);
      g.fill();
    }
  }
  for (let variant=0;variant<2;variant++) {
    g.save();
    g.translate(0,192+384*variant);
    for (let j=0;j<11;j++) {
      const t=j/11;
      const x=5+630*t;
      const y=Math.sin(6*t)*12;
      for (let side of [-1,1]) {
        const l=(150+random()*53)*(1-.5*t);
        const a=side*(.48+random()*.4);
        for(let k=0;k<4;k++) {
          const u=k*.2;
          spray(x+Math.cos(a)*l*u,y+Math.sin(a)*l*u,a+(k%2 ? -.4 : .33),l*(.52-u*.3),.84);
        }
        spray(x,y,a,l,1);
      }
      spray(x,y,random()*.22-.11,105+random()*35,1);
    }
    spray(570,0,0,168,1);
    g.restore();
  }
  const tex=new THREE.CanvasTexture(c);
  tex.anisotropy=2;
  return tex;
}

export function foliage({group, uniforms, random, mobile, radius, spark}) {
  const positions=[], data=[], indices=[];
  const texture = sprayTexture(random);
  const steps = 6;
  // The main branch sags under the snow, then turns up at the tip.
  function bough(y,a,length,reach,span,twist,slope,light,support=false) {
    const base=positions.length/3;
    const v0=support ? (twist>0?.5:0) : (random()>.5 ? .5 : 0);
    const si=Math.sin(a), co=Math.cos(a), bend=support ? 0 : (random()-.5)*.23;
    for (let i=0;i<=steps;i++) {
      const t=i/steps, d=length-reach*(1-t);
      const h=y+slope*(1-t)-.13*Math.sin(Math.PI*t)*reach;
      const tilt=twist+.19*Math.sin(a*11+t*3);
      for(let j=-1;j<=1;j++) {
        const f=j*span*.5;
        const lateral=f*Math.cos(tilt)+bend*t*t;
        positions.push(si*d+co*lateral,h+f*Math.sin(tilt)-.5*f*f,co*d-si*lateral);
        data.push(t,v0+.25+j*.245,light*(.48+.52*t),support ? -1 : a);
        if (i<steps && j<1) {
          const k=base+i*3+j+1;
          indices.push(k,k+3,k+1,k+1,k+3,k+4);
        }
      }
    }
  }
  for(let tier=0;tier<18;tier++) {
    const level=tier/18;
    const y=.73+level*7.19;
    const count=Math.round((mobile ? 19 : 23)*(1-.70*level));
    for(let i=0;i<count;i++) {
      const a=(i+random()*.42)*2*Math.PI/count+tier*2.4;
      const h=y+(random()-.5)*.28;
      const r=radius(h)*(.87+random()*.2);
      const span=.38+.84*(1-level);
      const drop=(.9+random()*.27)*(1-level)-.20;
      const arm=r*.94;
      bough(h,a,r,arm,span,random()*.55-.27,drop,.67+random()*.24);
      bough(h,a,r*.97,arm,span*.83,1.21+random()*.8,drop,.55+random()*.31);
      for(const sign of [-1,1]) {
        const reach=Math.min(r*.85,.55+random()*.6);
        const angle=a+sign*(.075+random()*.068);
        const depth=r*(.87+random()*.15);
        const ht=h+.11+random()*.26;
        bough(ht,angle,depth,reach,span*.65,sign*(.42+random()*.55),drop*.2-.04,.78+random()*.29);
        for(let p=0;p<(mobile?5:10);p++){
          const ang=angle+random()*.21-.105, d=depth*(.81+random()*.32);
          spark(d*Math.sin(ang),ht+(random()-.44)*.49,d*Math.cos(ang),.045+random()*.125,random(),0);
        }
      }
    }
  }
  for(let i=0;i<15;i++) bough(7.91,i*2.4,.1,.15,.3,i*1.5,-.86,.85);
  bough(4.92,0,2.03,1.1,.48,.6,.12,1.08);
  bough(4.92,0,2.01,1.1,.43,-.51,.15,.91);
  // Stiffer, snow-covered sprigs directly above the two pivot points.
  // Leave the seeded branch/ornament sequence elsewhere on the fir untouched.
  for(const mount of mounts) {
    const [x,y,z]=hookPosition(mount,.78);
    const angle=Math.atan2(x,z),length=Math.hypot(x,z)+.066;
    bough(y+.02,angle,length,1.31,.41,.48,.16,.99,true);
    bough(y+.02,angle,length,1.31,.35,-.67,.16,.93,true);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('branch',new THREE.Float32BufferAttribute(data,4));
  geo.setIndex(indices);
  group.add(new THREE.Mesh(geo,new THREE.ShaderMaterial({
    uniforms:{...uniforms,sprays:{value:texture}},side:THREE.DoubleSide,
    vertexShader:`
    uniform float time, growth;
    attribute vec4 branch;
    varying vec3 point;
    varying vec3 tex;
    varying vec3 tint;
    varying float reveal;
    void main(){
      vec3 pos = position;
      float width=length(pos.xz);
      float wind=branch.w<0.?0.:sin(time*.89+pos.y*.68+branch.w*3.);
      pos.y+=wind*.035*branch.x*branch.x;
      pos.x+=.017*wind*branch.x;
      reveal=smoothstep(-.06,.63,(growth*8.75)-pos.y+.105*wind);
      pos.xz*=.74+.26*reveal;
      tex=branch.xyz;
      float glow=.5+.5*sin(3.61*pos.y-atan(pos.x,pos.z)+.5);
      float light=.78+.28*glow+.23*clamp(width*.68,.0,1.);
      tint=mix(vec3(.83,.89,1.04),vec3(1.24,.96,1.),glow)*light;
      point=(modelMatrix*vec4(pos,1.)).xyz;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(pos,1.);
    }`,
    fragmentShader:`
    uniform sampler2D sprays;
    ${relightGLSL}
    varying vec3 point;
    uniform float pulse;
    varying vec3 tex;
    varying vec3 tint;
    varying float reveal;
    void main(){
      if(reveal<.025)discard;
      vec4 sampleColor=texture2D(sprays,tex.xy);
      if(sampleColor.a*reveal<.29)discard;
      vec3 snow=sampleColor.rgb*tex.z*tint*(1.+.48*(1.-sampleColor.a));
      vec3 lit=snow+vec3(1.,.54,.29)*(.83*(1.-reveal)+.061*pulse);
      gl_FragColor=vec4(relitSurface(lit,point),1.);
    }`,
  })));
}

