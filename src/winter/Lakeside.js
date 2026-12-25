import * as THREE from 'three';
import villageUrl from './lakeside/village.webp';

const { sin, cos, PI } = Math;
const TAU = PI * 2;
const railRadius = 26.72;
const moon = [1,1,1];
const ink = [.075,.074,.123];
const pale = [.61,.68,.82];
const brick = [.29,.14,.13];
const gilded = [1,.76,.36];
const shading = (c,k)=>c.map(channel=>channel*k);
const point = (a,r,y)=>[sin(a)*r, y, -cos(a)*r];
const verge = a=>25.27+.52*sin(7*a+.9)+.27*cos(16*a-.2)+.22*sin(31*a);
const ridge = (a,r)=>.33+Math.max(0,r-29) * (.165+.04*cos(a*7)+.06*sin(a*3+.3));
const clearing = a=>Math.min(1,Math.max(0,(1-cos(a)-.006)*15));

function materials(skin) {
  skin.anisotropy=2;
  const time={value:0}, pulse={value:0};
  const solid = new THREE.ShaderMaterial({
    side:THREE.DoubleSide,
    uniforms:{atlas:{value:skin},time,pulse},
    vertexShader:`
      attribute vec3 tint;
      varying vec2 tex;
      varying vec3 color;
      varying float distanceToCamera;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        distanceToCamera=length(p.xyz);
        tex=uv;
        color=tint;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      uniform sampler2D atlas;
      uniform float time,pulse;
      varying vec2 tex;
      varying vec3 color;
      varying float distanceToCamera;
      void main(){
        vec4 paint=texture2D(atlas,tex);
        if(paint.a<.31)discard;
        // Mip levels can make the narrow tips of distant snow firs look
        // squared off. Taper the two spruce cutouts in atlas space.
        if(tex.y>.25&&tex.y<.50&&tex.x>.25&&tex.x<.75){
          vec2 crown=fract(tex*4.);
          if(abs(crown.x-.5)>(1.-crown.y)*.306+.007)discard;
        }
        vec3 c=paint.rgb*color;
        float light=smoothstep(.46,.9,paint.r)*smoothstep(.08,.43,paint.r-paint.b);
        c+=light*vec3(.18,.078,.018)*(.7+pulse+.22*sin(2.*time+tex.x*41.));
        float fog=smoothstep(31.,74.,distanceToCamera)*.66;
        c=mix(c,vec3(.36,.366,.58),fog*(1.-.85*light));
        gl_FragColor=vec4(c,1.);
      }`,
  });
  const haze = new THREE.ShaderMaterial({
    uniforms:{time,pulse},transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    vertexShader:`
      attribute vec4 bloom;
      varying vec3 color;
      varying vec2 spot;
      uniform float time,pulse;
      void main(){
        float age=fract(time*(bloom.y<0.? .81:.24)+bloom.w);
        vec3 p=position;
        float size=bloom.x;
        float k=bloom.y;
        if(k!=0.){
          p.x+=k*age*age*.72+sin(age*4.+time+bloom.w)*.16*age;
          p.y+=age*bloom.x;
          size*=.16+age*.8;
          color=vec3(.7,.75,.93)*bloom.z*(1.-age)*smoothstep(0.,.1,age);
        }else{
          color=vec3(1.,.442,.114)*bloom.z*(.86+.06*sin(time*2.1+bloom.w*25.)+pulse*.14);
        }
        vec4 v=modelViewMatrix*vec4(p,1.);
        v.xy+=uv*size;
        spot=uv;
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader:`
      varying vec2 spot;
      varying vec3 color;
      void main(){
        float d=max(0.,1.-length(spot));
        gl_FragColor=vec4(color,d*d*d);
      }`,
  });
  return {solid,haze,time,pulse};
}

// Geometry is baked in local groups, then batched. Every model has a fixed
// world transform. Only the chimney billows and small blooms face the lens.
function batch(group,mat,random){
  const xyz=[],uv=[],tint=[],indices=[];
  const centers=[],corners=[],bloom=[],hazeIndices=[];
  const quad=(idx,base)=>idx.push(base,base+1,base+2,base,base+2,base+3);
  function patch(vertices,tile,col=moon){
    const first=xyz.length/3;
    const u=tile%4, v=Math.floor(tile/4);
    for(let i=0;i<vertices.length;i++){
      const p=vertices[i],x=i===2&&vertices.length===3?.5:i===0||i===3?.009:.991;
      xyz.push(p[0],p[1],p[2]);
      if(tile===15)uv.push(.875,.125);
      else uv.push((u+x)/4,1-(v+(i<2?.991:.009))/4);
      tint.push(...(p[3]||col));
    }
    if(vertices.length===3)indices.push(first,first+1,first+2);
    else quad(indices,first);
  }
  function mist([x,y,z],radius,power,drift=0){
    const first=centers.length/3;
    const seed=random();
    for(let i=0;i<4;i++){
      centers.push(x,y,z);
      corners.push(i===1||i===2?1:-1,i>=2?1:-1);
      bloom.push(radius,drift,power,seed);
    }
    quad(hazeIndices,first);
  }
  function model([cx,cy,cz],yaw){
    const sn=sin(yaw), cs=cos(yaw);
    const at=([x,y,z])=>[cx+x*cs+z*sn,cy+y,cz-x*sn+z*cs];
    const face=(points,tile=15,color=moon)=>patch(points.map(at),tile,color);
    function box(x,y,z,w,h,d,color,front=15,side=15){
      const l=x-w/2,r=x+w/2,t=y+h,n=z+d/2,f=z-d/2;
      face([[l,y,n],[r,y,n],[r,t,n],[l,t,n]],front,color);
      face([[r,y,f],[l,y,f],[l,t,f],[r,t,f]],front,color);
      face([[r,y,n],[r,y,f],[r,t,f],[r,t,n]],side,shading(color,.8));
      face([[l,y,f],[l,y,n],[l,t,n],[l,t,f]],side,shading(color,.69));
      face([[l,t,n],[r,t,n],[r,t,f],[l,t,f]],15,shading(color,.96));
    }
    const glow=(x,y,z,r,p)=>mist(at([x,y,z]),r,p);
    function smoke(x,y,z,r,drift=1){
      for(let i=0;i<11;i++)mist(at([x,y,z]),r,.23,drift);
    }
    return {face,box,glow,smoke};
  }
  function finish(){
    function mesh(positions,coords,data,index,material,name,components){
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
      geo.setAttribute('uv',new THREE.Float32BufferAttribute(coords,2));
      geo.setAttribute(name,new THREE.Float32BufferAttribute(data,components));
      geo.setIndex(index);
      const result=new THREE.Mesh(geo,material);
      result.name=group.name+' '+name;
      group.add(result);
    }
    mesh(xyz,uv,tint,indices,mat.solid,'tint',3);
    mesh(centers,corners,bloom,hazeIndices,mat.haze,'bloom',4);
  }
  return {model,patch,mist,finish};
}

function chalet(m,width,height,version,random,chimney=true){
  const {box,face,glow,smoke}=m;
  const side=width*(.81+random()*.36);
  const r=width/2,z=side/2;
  const shade=.90+random()*.2;
  const walls=[shade,shade*(.985+.11*sin(width*10)),shade*(.85+.34*random())];
  const top=height+width*(.39+.195*random());
  box(0,-.11,0,width,height+.11,side,walls,version,version+2);
  const overhang=r*1.18, end=z+.13*width;
  const bottom=height-.15*(top-height);
  const white=shading(moon,.75+random()*.22);
  for(const sign of [-1,1]){
    const depth=sign*(z+.015);
    face([[-r,height,depth],[r,height,depth],[0,top,depth]],4,walls);
    const edge=sign*overhang;
    face([[edge,bottom,-end],[edge,bottom,end],[0,top+.12,end],[0,top+.12,-end]],5,shading(white,sign===1?1:.88));
    face([[edge,bottom-.099,-end],[edge,bottom-.099,end],[edge,bottom,end],[edge,bottom,-end]],15,ink);
    for(const side of [1,-1]){
      const d=side*end;
      face([[0,top-.026,d],[edge,bottom-.13,d],[edge,bottom,d],[0,top+.12,d]],15,shading(pale,sign>0?1:.8));
    }
    for(let j=0;j<8;j++){
      const t=j/8;
      glow(edge*t,top-.01-(top-bottom)*t,end+.03,width*.096,j%3?.63:.91);
    }
    glow(r*sign*.64,height*.36,z+.1,width*.59,.54);
  }
  if(chimney){
    const x=width*.25, y=top+.26;
    box(x,top-width*.44,0,width*.117,width*.44+.26,width*.15,brick);
    box(x,y,0,width*.153,.10,width*.19,ink);
    box(x,y+.10,0,width*.168,.067,width*.198,pale);
    smoke(x,y+.12,0,width*.89);
  }
  glow(0,height+.3*(top-height),z+.16,width*.39,.26);
}

function belfry(m){
  const {box,face,glow}=m;
  box(0,-.4,0,1.81,3.8,1.81,[.265,.187,.22]);
  box(0,3.4,0,1.8,1.84,1.8,moon,6,6);
  box(0,5.24,0,1.75,1.61,1.75,moon,7,7);
  for(const y of [2.87,5.20,6.77]){
    box(0,y,0,2.08,.16,2.08,ink);
    box(0,y+.16,0,2.08,.051,2.08,pale);
  }
  for(let i=0;i<4;i++){
    const foot=a=>[1.77*sin(a),6.92,1.77*cos(a)];
    const mid=a=>[.83*sin(a),7.75,.83*cos(a)];
    const u=PI*.25+i*PI*.5,v=u+PI*.5;
    const tint=i%2?[.28,.33,.54]:[.118,.159,.284];
    face([foot(u),foot(v),mid(v),mid(u)],15,tint);
    face([mid(u),mid(v),[0,10,0]],15,shading(tint,.9));
    glow(sin(v)*.85,4.29,cos(v)*.85,1.9,.26);
  }
  box(0,9.97,0,.052,.53,.052,gilded);
  box(0,10.24,0,.43,.063,.054,gilded);
  glow(0,10.26,0,.82,.83);
}

function forest(batch,random,mobile){
  function tree(a,r,height,dressed=false){
    const y=ridge(a,r)-.23;
    const kind=dressed?8:random()<.5?9:10;
    const at=point(a,r,y);
    const broad=height*(.44+.215*random());
    const tileShade=r>36 ? [.87,1.02,1.09]:moon;
    for(let i=0;i<(r>36?2:3);i++){
      const {face}=batch.model(at,-a+i*(r>36?PI/2:PI/3));
      face([[-broad,0,0],[broad,0,0],[broad,height,0],[-broad,height,0]],kind,tileShade);
    }
    if(dressed)batch.mist(point(a,r,y+height*.96),.64,.64);
  }
  for(let i=0;i<40;i++){
    const a=TAU*i/40;
    const y=ridge(a,46)-1.45;
    const h=(5.27+random()*2.05)*(.5+.5*clearing(a));
    batch.model(point(a,46,y),-a).face([[-4.3,0,0],[4.3,0,0],[4.3,h,0],[-4.3,h,0]],11);
  }
  for(let i=0;i<37;i++) {
    const a=TAU*i/37+.09;
    const y=ridge(a,36)-.86;
    const h=(4.15+random()*1.3)*(.5+.50*clearing(a));
    batch.model(point(a,36,y),-a).face([[-3.52,0,0],[3.52,0,0],[3.52,h,0],[-3.52,h,0]],11);
  }
  for(let j=0;j<(mobile?340:650);j++){
    const a=random()*TAU;
    const r=34.8+random()*9;
    tree(a,r,(1.9+random()*4.34)*(.34+.66*clearing(a)));
  }
  for(let j=0;j<59;j++){
    const a=(j+random()*.84)*TAU/59;
    if(cos(a)>.95)continue;
    tree(a,27.83+random()*.57,1.1+random()*3.27,j%3===1);
    if(j%5===0)tree(a+.042,28.1,1.12+random()*1.8);
  }
  for(const a of [-.97,-.78,.82,1.05,1.09,2.36,2.56,-2.74,-1.85]){
    tree(a,28.15,4.2+random()*3.6);
    tree(a+.051,27.85,2.8+random()*2.1,true);
  }
}

function bank(batch,random){
  const steps=385;
  function section(i){
    const a=TAU*i/steps;
    const edge=verge(a);
    const p=sin(76*a)*.5+.5;
    const deeper=(r,y,col)=>[...point(a,r,y),shading(col,1+.043*sin(55*a)+.039*cos(118*a))];
    return [
      deeper(edge-.29,-.62,[.094,.139,.228]),
      deeper(edge-.04,-.16,[.195,.243,.402]),
      deeper(edge+.04,.029+.071*p,[.246,.31,.474]),
      deeper(edge+.11,.087+.09*p,[.537,.64,.806]),
      deeper(26.34,.317,[.33,.404,.577]),
      deeper(27.42,.317,[.39,.483,.67]),
      deeper(28.37,.35+.05*p,[.488,.556,.694]),
      deeper(31,ridge(a,31),[.224,.259,.39]),
      deeper(35,ridge(a,35),[.28,.33,.494]),
      deeper(44,ridge(a,44),[.135,.204,.315]),
      deeper(49,ridge(a,49)-1.0,[.175,.25,.382]),
      deeper(52,-8,[.125,.15,.26]),
    ];
  }
  let last=section(0);
  for(let i=1;i<=steps;i++){
    const next=section(i);
    for(let j=1;j<next.length;j++){
      batch.patch([last[j-1],next[j-1],next[j],last[j]],15);
    }
    const a=TAU*i/steps, b=TAU*(i-1)/steps;
    for(const r of [railRadius-.25,railRadius+.25]) {
      batch.patch([point(a,r-.066,.345),point(b,r-.066,.345),
        point(b,r+.066,.345),point(a,r+.066,.345)],15,[.24,.22,.3]);
    }
    last=next;
  }
  // Blue shadows and broken snowbanks between the cottages and track.
  for(let i=0;i<210;i++){
    const a=i*TAU/210, r=verge(a);
    const width=.15+.39*(.5+.5*sin(i*18.14));
    const at=point(a,r-.013,-.02);
    const m=batch.model(at,-a);
    const height=.018+.037*(.5+.5*cos(i*67.1));
    const top=[-.18*width,height,.07];
    const rim=k=>[width*sin(k*TAU/6),-.12,.35*width*cos(k*TAU/6)];
    for(let k=0;k<6;k++){
      m.face([rim(k),rim(k+1),top],15,shading(pale,.456+.061*cos(k*1.7)));
    }
  }
  for(let i=0;i<68;i++){
    const a=TAU*(i+random()*.29)/68;
    const r=26.17;
    const lamp=batch.model(point(a,r,.164),-a);
    const wide=1.14+random()*.42;
    if(cos(a)>.967)continue;
    for(let k=0;k<2;k++){
      const x=k?0:wide*.5,z=k?wide*.5:0;
      lamp.face([[-x,0,-z],[x,0,z],[x,wide,z],[-x,wide,-z]],14);
    }
    lamp.glow(0,wide*.79,.1,.89,.68);
    lamp.glow(0,.18,.05,1.27,.19);
  }
}

// Two tapered, snow-covered spurs reach from the western and eastern
// shore into the foreground. The camera can pass behind either one.
function headlands(batch,random) {
  const {sin,cos}=Math;
  for(const side of [-1,1]){
    function profile(q,v) {
      const x=(6.21+q*21.1 + .185*sin(8*v+q*4)+side*.06);
      const center=1.16+1.24*sin(8*q)+.32*side;
      const width=.07+4.91*Math.pow(q,.61)+.18*sin(30*q);
      const z=center+v*width+.11*sin(x*3+v);
      const height=(.12+Math.min(1,q*4.5)*(.43+.12*cos(x*2)+.13*sin(z*4.2)));
      const shore=Math.max(0,1-Math.abs(v)**3.7);
      const y=-.34+shore*(height+.34)*Math.min(1,.12+q*13)+.027*sin(z*6.1+x);
      const illumination=shore*(.6+.18*cos(x+z*3)+.19*sin(4*x)+.13*cos(4.1*z))+.088*random();
      const pool=Math.exp(-((q-.092)**2*2200+v*v*2.9));
      const tint=[.115+.39*illumination+.38*pool,.146+.437*illumination+.215*pool,.275+.46*illumination+.092*pool];
      return [x*side,y,z,tint];
    }
    let last;
    for (let i=0;i<=81;i++){
      const q=i/81;
      const strip=Array.from({length:18},(_,j)=>profile(q,j*2/17-1));
      if(last)for(let j=1;j<strip.length;j++)
        batch.patch([last[j-1],strip[j-1],strip[j],last[j]],15);
      last=strip;
    }
    const at=profile(.092,0);
    const lamp=batch.model(at,-.3*side);
    const s=side===1?.86:1;
    lamp.box(0,-.2,0,.149,.39,.149,ink);
    lamp.box(0,.03,0,.062,s*1.5,.062,ink);
    lamp.box(0,s*1.42,0,.29,.094,.29,ink);
    const top=s*1.91;
    for(let k=0;k<4;k++){
      const corner=i=>[cos(i*PI/2+PI/4)*.26,top,sin(i*PI/2+PI/4)*.26];
      const low=i=>[cos(i*PI/2+PI/4)*.168,s*1.51,sin(i*PI/2+PI/4)*.168];
      lamp.face([low(k),low(k+1),corner(k+1),corner(k)],15,[1,.905,.61]);
      lamp.face([corner(k),corner(k+1),[0,top+.184,0]],15,ink);
      const [x,y,z]=corner(k);
      lamp.box(x*.87,y-.37,z*.87,.021,.39,.021,ink);
    }
    lamp.box(0,top+.15,0,.048,.103,.048,gilded);
    for(const dir of [-1,1]){
      lamp.glow(0,s*1.72,.255*dir,.78,.72);
      lamp.glow(0,s*1.72,.259*dir,1.16,.19);
    }
    for(let j=0;j<59;j++){
      const q=j<9?.127+j*.008:.105+random()*.795;
      const v=j<9?-.58+.81*random():random()*1.64-.82;
      const base=profile(q,v);
      const h=j<9?1.55+random()*2.44:(.85+Math.pow(random(),2)*3.12)*Math.min(q*6,.91);
      const m=batch.model([base[0],base[1]-.104,base[2]],random()*PI);
      for(let k=0;k<3;k++){
        const x=h*.46*cos(k*PI/3),z=h*.46*sin(k*PI/3);
        m.face([[-x,0,-z],[x,0,z],[x,h,z],[-x,h,-z]],j%8===1?8:9,[.91,.92,1.04]);
      }
    }
  }
}


function streets(batch,random){
  // Separate streets on different elevations. The northern axis remains
  // open along the snow spit for a clean line of sight to the mountains.
  function cottage(a,r,w,h,version,turn,smoke) {
    const base=ridge(a,r)-.08;
    chalet(batch.model(point(a,r,base),-a+turn),w,h*.91,version,random,smoke);
  }
  for(let j=0;j<55;j++){
    const a=(j+.4)*TAU/55;
    if(cos(a)>.925||sin(a*5+.4)<-.66)continue;
    const w=1.92+random()*1.33;
    cottage(a,35.6+random()*2,w,w*(.5+.46*random()),j%2,.51*(random()-.5),j%4===2);
  }
  for(let j=0;j<45;j++){
    const a=(j+.45)*TAU/45;
    if(cos(a)>.52||cos(5*a+.5)<-.59)continue;
    const w=2.17+random()*1.44;
    cottage(a,30.5+random(),w,w*(.57+.25*random()),j%2,.55*(random()-.5),j%3!==1);
  }
  for(const [a,r,w,h,version,turn] of [
    [-.342,30.2,1.9,1.4,0,.02],[-.431,31.23,2.81,1.66,1,.13],
    [-.526,30.33,2.74,1.5,0,-.17],[-.68,30.97,3.51,2.46,0,.19],
    [-.844,30.8,3.32,2.91,1,.18],[-.987,31.6,3.46,2.14,0,.16],
    [.348,29.4,1.74,1.32,0,-.15],[.423,31.65,2.62,1.96,1,-.048],
    [.503,30.1,2.57,1.54,0,-.05],[.648,31.1,3.63,2.84,1,-.1],
    [.811,31.4,3.41,2.51,0,-.09],[.962,30.8,3.64,2.56,1,-.13],
  ]) cottage(a,r,w,h,version,turn,w>2.22);
  belfry(batch.model(point(-.568,34,-.43),.46));
}

// Each carriage has its own tangent to the circular track and rides on
// the same rotating parent. A single draw call moves the entire train.
function railway(batch){
  for(let i=0;i<5;i++){
    const a=-i*1.84/railRadius;
    const {box,face,glow,smoke}=batch.model(point(a,railRadius,.34),-a);
    const engine=i===0;
    const length=1.72,height=1.04;
    for(const d of [-.353,.353]){
      face([[-.86,0,d],[.86,0,d],[.86,height,d],[-.86,height,d]],engine?12:13);
    }
    box(0,.13,0,1.79,.137,.68,ink);
    if(engine){
      box(-.54,.31,0,.6,.61,.68,brick);
      box(-.54,.91,0,.68,.068,.737,pale);
      box(.28,.29,0,1.014,.313,.555,ink);
      box(.42,.6,0,.16,.36,.153,ink);
      box(.796,.491,0,.043,.149,.183,gilded);
      smoke(.38,.98,0,1.78,-1.84);
      glow(.853,.534,.21,1.31,.93);
    }else{
      box(0,.25,0,length-.014,.572,.68,brick);
      box(0,.841,0,length,.065,.719,pale);
      for(const x of [-.45,.45])glow(x,.61,.387,.74,.4);
    }
    for(const x of [-.614,-.38,.38,.614]){
      for(const z of [-.368,.368]){
        for(let k=0;k<8;k++){
          const rim=j=>[x+.115*sin(j*PI/4),.132+.115*cos(j*PI/4),z];
          face([rim(k),rim(k+1),[x,.132,z]],15,k%2===0?ink:[.25,.177,.193]);
        }
      }
    }
  }
}

export async function createLakeside(scene,{mobile=false}={}) {
  const mat=materials(await new THREE.TextureLoader().loadAsync(villageUrl));
  const village=new THREE.Group(), train=new THREE.Group();
  village.name='Snowbound lakeside';
  train.name='Lakeside express';
  scene.add(village,train);
  let seed=913;
  function random(){
    seed^=seed<<13;
    seed^=seed>>>17;
    seed^=seed<<5;
    return (seed>>>0)/4294967296;
  }
  const still=batch(village,mat,random);
  bank(still,random);
  streets(still,random);
  forest(still,random,mobile);
  headlands(still,random);
  still.finish();
  const moving=batch(train,mat,random);
  railway(moving);
  moving.finish();
  function update({time=0,pulse=0}={}){
    mat.time.value=time;
    mat.pulse.value=pulse;
    train.rotation.y=.79-time*.0441;
  }
  update();
  return {update};
}
