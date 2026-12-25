import * as THREE from 'three';
import { relightGLSL } from './Relight.js';

const tau = Math.PI*2;
const GOLD = 0xffbf75, CREAM = 0xffefdb, ROSE = 0xf25c8f, BLUSH = 0xffb9cc;
const paint = [0xb82b5a, ROSE, 0xff94bc, BLUSH, GOLD, 0xff995d, CREAM, 0xffeff7];

const vertexShader = `
uniform float time,growth;
attribute vec3 shades;
attribute vec4 mount;
varying vec3 point;
varying vec3 N,V,color;
varying float reveal,kind;
varying vec2 coord;
void main(){
  vec3 anchor=mount.xyz;
  kind=mount.w;
  reveal=smoothstep(-.04,.43,growth*8.6-anchor.y);
  vec3 p=position;
  vec3 n=normal;
  #ifdef USE_INSTANCING
    p=(instanceMatrix*vec4(p,1.)).xyz;
    n=mat3(instanceMatrix)*n;
  #endif
  vec3 offset=p-anchor;
  p=anchor+offset*reveal;
  if(anchor.y>.64){
    p.x+=.023*sin(time*1.7+anchor.z*3.+anchor.y);
    p.y+=.016*cos(time*1.41+anchor.x*4.);
  }
  vec4 mv=modelViewMatrix*vec4(p,1.);
  point=(modelMatrix*vec4(p,1.)).xyz;
  N=normalMatrix*n;
  V=-mv.xyz;
  coord=uv;
  color=shades;
  gl_Position=projectionMatrix*mv;
}`;

const fragmentShader = `
  ${relightGLSL}
  varying vec3 point;
  varying vec3 N,V,color;
  varying float reveal,kind;
  varying vec2 coord;
  uniform float pulse;
  uniform sampler2D cards;
  void main(){
    if(reveal<.025)discard;
    vec3 n=normalize(N),v=normalize(V);
    if(!gl_FrontFacing)n=-n;
    vec3 r=reflect(-v,n);
    float rim=pow(1.-clamp(dot(v,n),0.,1.),2.3);
    float gloss=pow(max(0.,dot(r,normalize(vec3(-.53,.69,.53)))),25.);
    float edge=pow(max(0.,dot(r,normalize(vec3(.7,.43,.21)))),11.);
    vec3 refl=vec3(1.,.82,.63)*smoothstep(-.3,.5,r.y)
      +vec3(.69,.57,.92)*(1.-smoothstep(-.97,-.58,r.y))
      +vec3(.83,.36,.51)*pow(abs(r.x),6.);
    vec3 result=color*(.32+.28*(n.y+.5)+refl*.57)
        +rim*vec3(.94,.52,.42)+2.3*gloss+edge*vec3(1.,.83,.88);
    if(kind>.5 && kind<1.5) {
      // Satin has a soft, wide highlight.
      result=color*(.64+.34*n.y+.35*n.x)+.18*refl+.5*gloss;
    } else if(kind>1.5 && kind<2.5) {
      vec4 card=texture2D(cards,coord);
      if(card.a<.45)discard;
      result=card.rgb+.08*edge;
    } else if(kind>2.5) {
      // A translucent glass shell with a thin, iridescent edge.
      result+=rim*vec3(.47,.84,1.)+.13*refl;
      gl_FragColor=vec4(relitSurface(result,point),clamp(.11+rim*1.8+gloss+edge,.11,1.));
      return;
    }
    result+=vec3(1.,.63,.35)*(.06*pulse+1.-reveal);
    gl_FragColor=vec4(relitSurface(result,point),1.);
  }`;

function tagAtlas(photos) {
  const c=document.createElement('canvas');
  const tile=300;
  c.width=c.height=tile*3;
  const g=c.getContext('2d');
  function line(x,y,u,v){
    g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.stroke();
  }
  const stars=[
    [[-112,-72],[-35,-42],[39,-53],[117,-77],[76,8],[15,85],[-58,61],[-112,-72]],
    [[-110,-40],[-56,-78],[-20,-34],[17,-61],[36,-88],[33,-53],[109,-6],[87,54],[35,90],[54,39],[13,2],[-20,-34]],
  ];
  for(let i=0;i<9;i++){
    g.save();
    g.translate(150+i%3*tile,150+Math.floor(i/3)*tile);
    g.strokeStyle='#fff3c9';
    g.fillStyle='#fff2de';
    g.lineWidth=10;
    g.lineCap='round';
    g.shadowColor='#ff9954';
    g.shadowBlur=8;
    if(i===0 || (i>=3 && !photos[i-3])) {
      for(let j=0;j<6;j++){
        line(0,0,0,131);
        for(const y of [51,86])for(const side of [1,-1])line(0,y,side*30,y+25);
        g.rotate(tau/6);
      }
    } else if(i<3) {
      g.beginPath();
      g.arc(0,0,133,0,tau);
      g.stroke();
      g.fillStyle='#392949';
      g.fill();
      g.fillStyle='#fff4da';
      stars[i-1].forEach(([x,y],j,path)=>{
        if(j>0)line(...path[j-1],x,y);
        g.beginPath();g.arc(x,y,10,0,tau);g.fill();
      });
    } else {
      const photo=photos[i-3];
      const sz=Math.min(photo.width,photo.height);
      g.fillRect(-113,-121,226,249);
      g.strokeStyle='#ebb77e';g.strokeRect(-115,-123,230,253);
      if(sz>0)g.drawImage(photo,(photo.width-sz)/2,(photo.height-sz)/2,sz,sz,-103,-111,206,206);
      g.fillStyle='#fc7792';
      g.beginPath();g.arc(0,111,6,0,tau);g.fill();
    }
    g.restore();
  }
  return new THREE.CanvasTexture(c);
}

function charm(heart) {
  const s=new THREE.Shape();
  if(heart){
    s.moveTo(0,-1);
    s.bezierCurveTo(-1.8,.05,-.73,1.58,0,.62);
    s.bezierCurveTo(.73,1.58,1.8,.05,0,-1);
  } else {
    for(let i=0;i<10;i++){
      const r=i%2?.48:1.1;
      const a=i*tau/10;
      if(i)s.lineTo(Math.sin(a)*r,Math.cos(a)*r);else s.moveTo(0,r);
    }
    s.closePath();
  }
  return new THREE.ExtrudeGeometry(s,{depth:.14,bevelSize:.072,bevelThickness:.095,bevelSegments:2,curveSegments:6}).center();
}

// A gathered loop of ribbon, with each end returning to the knot.
function loop() {
  const points=[],triangles=[];
  for(let j=0;j<=17;j++){
    const a=j/17*tau;
    const x=(1-Math.cos(a))*.53,z=Math.sin(a)*.27;
    for(let s of [-1,1])points.push(x,x*.33+s*(.09+x*.34),z);
    if(j){
      const n=j*2;
      triangles.push(n-2,n,n+1,n+1,n-1,n-2);
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  geo.setIndex(triangles);
  geo.computeVertexNormals();
  return geo;
}

export function ornaments({group,uniforms,mobile,photos,radius,random,spark,shadows}) {
  const tags=tagAtlas(photos);
  const pile={};
  const shapes={
    ball:new THREE.SphereGeometry(1,mobile?12:18,mobile?8:12),
    glass:new THREE.SphereGeometry(1,22,14),
    cap:new THREE.CylinderGeometry(.88,1,1,8),
    cube:new THREE.BoxGeometry(),
    pendant:new THREE.OctahedronGeometry(),
    heart:charm(true),star:charm(false),loop:loop(),
  };
  for(let i=0;i<9;i++){
    const tile=new THREE.PlaneGeometry();
    const uv=tile.attributes.uv;
    for(let p=0;p<4;p++) uv.setXY(p,(i%3+uv.getX(p))/3,(2-Math.floor(i/3)+uv.getY(p))/3);
    shapes['tile'+i]=tile;
  }
  function put(name,x,y,z,sx,sy,sz,tint,turn=0,roll=0,kind=0){
    const m=new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0,turn,roll,'YXZ'));
    m.scale(new THREE.Vector3(sx,sy,sz));
    m.setPosition(x,y,z);
    (pile[name]??=[]).push({m,x,y,z,kind,color:new THREE.Color(tint).convertLinearToSRGB()});
  }
  function bow(x,y,z,s,tint,a,gift=false){
    for(const sign of [-1,1]){
      const turn=a+(sign===-1?Math.PI:0);
      put('loop',x,y,z,s,s,s,tint,turn,0,1);
      if(!gift){
        const d=sign*s*.34;
        put('cube',x+Math.cos(a)*d,y-s*.47,z-Math.sin(a)*d,s*.32,s*1.13,s*.075,tint,a,sign*.58,1);
      }
    }
    put('ball',x,y,z,s*.23,s*.23,s*.23,GOLD,a);
  }
  // Four families of parcels sit in the snow, leaving a path to the tree.
  // Each tuple gives x, z, width, height and yaw. Lower edges sink into drifts.
  const parcels = [
    [-1.86, 1.78, .67, .61, -.22], [-1.35, 2.32, .39, .32, .26],
    [-2.33, 2.34, .34, .29, -.19], [-2.55, 1.57, .46, .50, .29],
    [-1.89, 2.48, .31, .40, .08],
    [1.47, 1.95, .58, .50, .17], [2.10, 1.67, .49, .58, -.32],
    [1.98, 2.26, .37, .32, .08], [1.12, 2.49, .32, .29, -.16],
    [2.05,-1.15, .58, .53, -.64], [2.63, -.82, .48, .36, .09],
    [1.77,-1.78, .46, .49, .17], [2.44,-1.92, .45, .30, -.41],
    [-1.18,-2.03, .53, .61, .34], [-1.86,-1.91, .42, .28, .13],
    [-1.60,-2.57, .42, .42, -.15], [-.94,-2.65, .38, .38, .28],
  ];
  parcels.forEach(([x,z,s,h,turn],i)=>{
    const y=h*.5;
    const tint=paint[[0,4,6,2,1,7,0,3,4,2,0,6,4,1,2,4,0][i]];
    const tie=i%3===1?CREAM:GOLD;
    put('cube',x,y,z,s,h,s,tint,turn,0,1);
    put('cube',x,h-.009,z,s*1.055,h*.21,s*1.055,tint,turn,0,1);
    for(const angle of [turn,turn+tau/4])put('cube',x,y,z,s*.16,h+.09,s*1.071,tie,angle);
    bow(x,h+.09,z,s*.3,tie,turn,true);
    spark(x,h+.17,z,s*.45,.2,1);
    shadows.push({x,z,s,turn});
    // Preserve the established deterministic arrangement of the hanging ornaments.
    for(let k=0;k<4;k++)random();
  });
  let tile=0;
  for(let row=0;row<9;row++){
    const count=21-row*2;
    for(let k=0;k<count;k++){
      let a=tau*(k+.6*random()+row*.43)/count;
      const y=1.01+.752*row+random()*.37;
      const r=radius(y)+.014+random()*.11;
      // Move the large bauble behind the left skirt outward along its tier.
      if(row===3 && Math.abs(r*Math.sin(a)+.78)<.18 && Math.cos(a)>.78)a-=.18;
      const x=r*Math.sin(a),z=r*Math.cos(a);
      if(Math.hypot(x,y-4.2,z-1.96)<.77)continue;
      const s=(.087+random()*.098)*(1-row*.046);
      const tint=paint[Math.floor(random()*paint.length)];
      const type=(row*7+k*5)%17;
      if(type===0 || type===10) {
        bow(x,y,z,s*1.63,random()>.25?ROSE:BLUSH,a);
      } else {
        const height=type===1||type===2||type===3||type===11 ? s*1.34 : s;
        put('cap',x,y+height+.096,z,.006,.22,.006,GOLD);
        put('cap',x,y+height,z,s*.29,.06,s*.29,GOLD);
        if(type===1 || type===2 || type===3 || type===11) {
          const photoIndex=type===1||type===2?-1:tile++;
          const tileIndex=type===1?0:type===2?1+(k%2):photoIndex<Math.min(6,photos.length)?3+photoIndex:0;
          put('tile'+tileIndex,x,y,z,s*3,s*3,1,CREAM,a,(random()-.5)*.56,2);
        } else if(type===4 || type===5) {
          put(type===4?'heart':'star',x,y,z,s,s,s,type===4?ROSE:GOLD,a);
        } else if(type===6) {
          put('pendant',x,y,z,s*.68,s*1.62,s*.68,CREAM,a);
        } else if(type===7 || type===8) {
          put('glass',x,y,z,s,s,s,BLUSH,a,0,3);
          spark(x,y,z,s*1.77,.25,2);
        } else put('ball',x,y,z,s,s,s,tint,a);
        spark(x,y+s+.02,z,.23,random(),2);
      }
    }
  }
  // Crystal hanging fixture, the globe itself has its own refractive shader.
  put('cap',0,4.6,1.96,.104,.096,.104,GOLD);
  put('cap',0,4.78,1.96,.011,.29,.011,GOLD);

  const mat = new THREE.ShaderMaterial({
    uniforms:{...uniforms,cards:{value:tags}},vertexShader,fragmentShader,side:THREE.DoubleSide,
  });
  const glass=mat.clone();
  glass.uniforms=mat.uniforms;
  glass.transparent=true;
  glass.depthWrite=false;
  glass.side=THREE.FrontSide;
  for(const [name,items] of Object.entries(pile)) {
    const geo=shapes[name];
    const mesh=new THREE.InstancedMesh(geo,name==='glass'?glass:mat,items.length);
    const shade=[],mount=[];
    items.forEach(({m,x,y,z,kind,color},i)=>{
      mesh.setMatrixAt(i,m);
      shade.push(color.r,color.g,color.b);
      mount.push(x,y,z,kind);
    });
    geo.setAttribute('shades',new THREE.InstancedBufferAttribute(new Float32Array(shade),3));
    geo.setAttribute('mount',new THREE.InstancedBufferAttribute(new Float32Array(mount),4));
    group.add(mesh);
  }
}

