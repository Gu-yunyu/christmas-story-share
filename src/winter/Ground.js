import * as THREE from 'three';

const { sin, cos, exp, abs, max, min, hypot } = Math;
const tau = Math.PI * 2;
const lakeY = -.23;
const smooth = (a,b,x) => {
  const k = max(0,min(1,(x-a)/(b-a)));
  return k*k*(3-2*k);
};
const gaussian = x => exp(-x*x);

function sampler(seed) {
  return () => {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// x is lateral, -z leads back to the village. The two edges of the spit
// follow different inlets, with a saddle at z=-9 and a broad, distant bank.
function bank(z) {
  const bend = smooth(-1.65,-10.3,z) * (1-smooth(-10.3,-24,z));
  const neck = gaussian((z+8)/4.75);
  const far = smooth(-13,-27,z);
  const center = -.12 + bend*(5.15+.66*sin(.343*z+.06)) + .11*cos(2*z);
  const width = 4.53-2.38*neck+far*14-.26*max(0,z-.9);
  const left = center-width-.24*sin(1.16*z+.6)-.13*cos(2.48*z)-.045*sin(9.2*z);
  const right = center+width+.29*sin(1.43*z+1)-.14*cos(4.64*z)+.038*cos(13*z);
  return [left,right];
}
function tip(x) {
  return 3.24 - .047*x*x + .13*cos(2.27*x) - .072*sin(4.7*x)
    + .17*gaussian((x+1.98)/.79) - .29*gaussian((x+.62)/.55) + .125*sin(x*.91) + .045*cos(11.2*x);
}
function inland(x,z) {
  const [a,b] = bank(z);
  const across = min(x-a,b-x), along = tip(x)-z;
  const corner = max(0, 1.05-abs(across-along));
  return min(across,along)-.24*corner*corner;
}
function height(x,z,d=inland(x,z)) {
  const outside = smooth(1.94,4.38,hypot(x,z));
  const shelf = smooth(-.19,.27,d);
  const drifts = .068*sin(x*2.09+z*.94)+.047*cos(2.43*z-.73*x)+.024*cos(x*3.5-z*5.13);
  const rolls = .11*sin(x*.35-z*.46)+.058*cos(.81*x+.44*z)+.075;
  const low = .055 + drifts*(.18+.79*outside) + outside*rolls*smooth(0,4,d);
  const crest = .05*gaussian((d-.28)/.22)*(.78+.6*sin(x*2.3+z*2.9));
  const brokenEdge = .036*cos(5.28*x+8.1*z)+.019*sin(12.16*x-3.25*z);
  return (lakeY-.17+brokenEdge)*(1-shelf)+(low+crest)*shelf;
}

function snowMesh(group,mobile,uniforms,gifts,shrubs) {
  const nx = mobile ? 98 : 150, nz = mobile ? 144 : 214;
  const positions=[], features=[], indices=[];
  const random=sampler(7617);
  for(let j=0;j<=nz;j++){
    // Spend most of the mesh density on the near bank and the tree's footprint.
    const a=j/nz;
    const z=4.03-32.03*(a*.21+.79*a**3.13);
    const [left,right]=bank(z);
    for(let i=0;i<=nx;i++){
      const x=left-.32 + (right-left+.64)*i/nx;
      const d=inland(x,z);
      const rough=.006+.035*(1-smooth(.1,.65,d));
      const y=height(x,z,d)+rough*(random()-.5);
      positions.push(x,y,z);
      let occlusion=0, giftAO=0;
      for(const tree of shrubs) {
        const dx=x-tree.x, dz=z-tree.z;
        if(abs(dx)+abs(dz)>tree.s*1.6) continue;
        occlusion=max(occlusion,gaussian(hypot(dx,dz)/(tree.s*.34)));
      }
      if(z>-4 && abs(x)<4){
        for(const gift of gifts) {
          const dx=x-gift.x,dz=z-gift.z;
          if(abs(dx)+abs(dz)>gift.s*2.4)continue;
          const u=abs(cos(gift.turn)*dx-sin(gift.turn)*dz);
          const v=abs(sin(gift.turn)*dx+cos(gift.turn)*dz);
          const near=hypot(max(0,u-.43*gift.s),max(0,v-.43*gift.s));
          giftAO=max(giftAO,.62*gaussian(near/(gift.s*.34))+.38*gaussian(near/(gift.s*.73)));
        }
      }
      features.push(d,occlusion,giftAO,random());
      if(i<nx && j<nz) {
        const k=j*(nx+1)+i;
        indices.push(k,k+1,k+nx+1,k+nx+1,k+1,k+nx+2);
      }
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('surface',new THREE.Float32BufferAttribute(features,4));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader:`
      attribute vec4 surface;
      varying vec4 field;
      varying vec3 n,p;
      void main() {
        field=surface;
        n=normal;
        p=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec4 field;
      varying vec3 n,p;
      uniform float time, pulse, light, roots;
      // sRGB values used by the tree and by the shared post-processing pass.
      const vec3 snow=vec3(129.,148.,184.)/255.;
      const vec3 shadow=vec3(52.,69.,103.)/255.;
      const vec3 moon=vec3(185.,201.,227.)/255.;
      const vec3 lamp=vec3(234.,195.,212.)/255.;
      const vec3 blueIce=vec3(38.,52.,80.)/255.;
      float grain(vec2 st) {
        vec3 g=fract(st.xyx*.1031);
        g+=dot(g,g.yzx+33.33);
        return fract((g.x+g.y)*g.z);
      }
      void main(){
        vec3 N=normalize(n);
        float d=field.x;
        float r=length(p.xz);
        float slope=dot(N,normalize(vec3(-.65,.72,-.55)));
        float rough=grain(floor(p.xz*226.));
        float drift=.12*sin(1.6*p.x+.84*p.z)+.086*sin(p.z*4.1-p.x*.5)+.044*sin(4.7*p.x+1.23*p.z);
        float ripple=.5+.5*cos(p.z*6.1+p.x*2.4+sin(p.x*2.2)*1.5);
        float shine=slope+drift+field.w*.095;
        vec3 albedo=mix(shadow,snow,smoothstep(-.11,.85,shine));
        albedo=mix(albedo,moon,.81*smoothstep(.69,1.15,shine));
        albedo=mix(albedo,moon,.12*ripple*smoothstep(.82,1.,N.y));
        albedo=mix(albedo,blueIce,.42*smoothstep(5.,28.,-p.z));
        albedo=mix(blueIce,albedo,smoothstep(-.18,.16,d)*smoothstep(-.235,-.02,p.y));
        float warm=exp(-r*r*.069)*(1.-.78*smoothstep(2.54,3.74,r));
        float garland=.5+.5*cos(p.x*2.2+p.z*.61+.51*sin(.41*time))*sin(p.z*2.7-p.x);
        float glow=light*(.65+.27*garland+.093*pulse);
        albedo=mix(albedo,lamp,glow*warm);
        float treeShade=roots*(1.-smoothstep(.73,2.79,r))*(.77+.13*garland);
        float shadows=max(.7*field.y,max(treeShade,roots*field.z));
        albedo=mix(albedo,shadow*.68,.93*shadows);
        albedo+=.036*(rough-.5)+.034*(field.w-.5);
        float glitter=step(.991,rough)*pow(.5+.5*sin(time*1.86+field.w*124.),6.);
        gl_FragColor=vec4(albedo+glitter*vec3(.46,.45,.48),1.);
      }`,
  });
  const ground = new THREE.Mesh(geo,mat);
  ground.name='Snowy headland';
  group.add(ground);
}

// Merge boulders, their snow caps, and the thin broken ice into one draw.
// The water surface cuts through the lower rings of every rock.
function shoreline(group) {
  const vertices=[], shades=[];
  const random=sampler(2711);
  function tri(a,b,c,base,k) {
    vertices.push(...a,...b,...c);
    for(let j=0;j<3;j++)shades.push(base[0]*k,base[1]*k,base[2]*k);
  }
  function stone(x,z,size,ice) {
    const count=5+Math.floor(random()*4);
    const phase=random()*tau;
    const y=ice?lakeY:Math.max(lakeY,height(x,z)-size*.14);
    const bump=size*(ice?.086:.54+.4*random());
    const rings=[[],[],[],[]];
    for(let k=0;k<count;k++) {
      const angle=phase+tau*(k+random()*.29)/count;
      const r=size*(.79+.33*random());
      const dx=sin(angle)*r,dz=cos(angle)*r*.68;
      const lo=bump*(.25+.41*random());
      rings[0].push([x+dx*.98,y-size*.41,z+dz]);
      rings[1].push([x+dx*.87,y+lo,z+dz*.91]);
      rings[2].push([x+dx*.93,y+lo+bump*.126,z+dz*.93]);
      rings[3].push([x+dx*.57,y+bump*(.84+.11*random()),z+dz*.52]);
    }
    for(let k=0;k<count;k++) {
      const j=(k+1)%count;
      const lit=.68+.32*random();
      const rim=ice?[.56,.69,.87]:[.18,.24,.36];
      const cap=ice?[.44,.56,.75]:[.66,.75,.9];
      for(let r=0;r<3;r++) {
        const base=r===0?rim:cap;
        const f=r===1?.63:1;
        tri(rings[r][k],rings[r][j],rings[r+1][k],base,lit*f);
        tri(rings[r][j],rings[r+1][j],rings[r+1][k],base,lit*f*.96);
      }
      tri(rings[3][k],rings[3][j],[x,y+bump,z],cap,.94+random()*.09);
    }
  }
  const sites=[
    [-3.66,tip(-3.66),.34],[-2.97,tip(-2.97),.16],
    [.42,tip(.42),.11],[3.03,tip(3.03),.21],[3.78,tip(3.78),.38],
  ];
  for(let i=0;i<14;i++){
    const z=.83-1.53*i;
    sites.push([bank(z)[i%2],z,.16+.32*random()]);
  }
  for(const [x,z,s] of sites) {
    stone(x,z,s,false);
    for(let j=0;j<5;j++)stone(x+(random()-.5)*s*3.2,z+(random()-.5)*s*2,s*(.19+.5*random()),false);
  }
  for(let i=0;i<93;i++) {
    let x,z;
    if(i<58){
      x=random()*9.3-4.6;
      z=tip(x)+.12+random()**2*1.57;
    }else{
      z=1-random()*15;
      x=bank(z)[i%2]+(i%2?1:-1)*(.21+random()**2*2.1);
    }
    stone(x,z,.029+.174*random()**2,true);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geo.setAttribute('shade',new THREE.Float32BufferAttribute(shades,3));
  const mat=new THREE.ShaderMaterial({
    side:THREE.DoubleSide,
    vertexShader:`
      attribute vec3 shade; varying vec3 tint;
      void main(){tint=shade;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 tint;void main(){gl_FragColor=vec4(tint,1.);}`,
  });
  const mesh=new THREE.Mesh(geo,mat);
  mesh.name='Frosted rocks and ice floes';
  group.add(mesh);
}

// Each sapling uses two intersecting sprays, with a different silhouette for
// each plane. Their upper boughs catch moonlight, their lower ones sink in snow.
function saplings(group,shrubs) {
  const c=document.createElement('canvas');
  c.width=768;c.height=512;
  const g=c.getContext('2d');
  const random=sampler(117);
  g.lineCap='round';
  function twig(x,y,u,v,color,weight) {
    g.strokeStyle=color;g.lineWidth=weight;
    g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.stroke();
  }
  for(let side=0;side<2;side++) {
    g.save();
    g.translate(192+side*384,0);
    twig(0,7,0,510,'#182239',11);
    for(let i=0;i<112;i++) {
      const y=460-i*4.03;
      const dir=i%2?1:-1;
      const l=(.36+.64*random())*(16+y*.307);
      const tint=i%7===0?'#22344e':'#172540';
      for(let j=0;j<19;j++) {
        const p=j/19;
        const x=dir*p*l;
        const v=y+(p*.45-p*p*.13)*l;
        const h=(.44+.56*random())*(8+p*17);
        twig(x,v,x+dir*l*.08,v+h,tint,10);
        twig(x,v,x-dir*h*.8,v+h*.83,'#304567',5);
        if(random()>.38)twig(x,v,x+dir*7,v-h*.47,'#52749b',6);
        if(random()>.39 && i%5<3) {
          const shade=random()>.35?'#8ca0c0':'#b7c7dd';
          twig(x,v-4,x+dir*8,v-3,shade,5+random()*8);
        }
      }
    }
    g.restore();
  }
  const texture=new THREE.CanvasTexture(c);
  const vertices=[],uv=[],indices=[];
  for(const {x,z,s} of shrubs) {
    const y=height(x,z)-.07;
    const angle=random()*tau;
    for(let j=0;j<2;j++) {
      const a=angle+tau*j/4;
      const dx=sin(a)*s*.37,dz=cos(a)*s*.37;
      const i=vertices.length/3;
      vertices.push(x-dx,y,z-dz, x+dx,y,z+dz, x+dx,y+s,z+dz, x-dx,y+s,z-dz);
      uv.push(j*.5,0,(j+1)*.5,0,(j+1)*.5,1,j*.5,1);
      indices.push(i,i+1,i+2,i,i+2,i+3);
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setIndex(indices);
  geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  const mat=new THREE.ShaderMaterial({
    uniforms:{tree:{value:texture}},
    side:THREE.DoubleSide,
    vertexShader:`
      varying vec2 coord; varying float mist;
      void main(){
        coord=uv;
        mist=smoothstep(6.,25.,-position.z);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform sampler2D tree; varying vec2 coord; varying float mist;
      void main(){
        vec4 color=texture2D(tree,coord);
        if(color.a<.33)discard;
        gl_FragColor=vec4(mix(color.rgb,vec3(.27,.32,.52),mist*.38),1.);
      }`,
  });
  const mesh=new THREE.Mesh(geo,mat);
  mesh.name='Snowy spruce saplings';
  group.add(mesh);
}

// Let the bole flare into the snow beneath the lowest branches. Ridges
// split radially into short roots; they appear with the tree, not the shore.
function trunk(group,uniforms) {
  const geo=new THREE.CylinderGeometry(.17,.29,1.71,44,10,true);
  const pos=geo.attributes.position;
  const color=[];
  for(let i=0;i<pos.count;i++) {
    const x=pos.getX(i),z=pos.getZ(i),y=pos.getY(i)+.83;
    const a=Math.atan2(x,z);
    const furrow=.45+.32*cos(25*a+y*.42)+.18*sin(7*a);
    const toe=.18+.82*(.5+.5*cos(6*a+sin(3*a)))**4;
    const size=1+furrow*.084+toe*2.52*gaussian(y/.19);
    pos.setXYZ(i,x*size,y,z*size);
    const lit=(.55+.38*furrow+.22*cos(a*2))*smooth(.01,.24,y);
    color.push(.19+lit*.37,.17+lit*.18,.24+lit*.12);
  }
  geo.setAttribute('tint',new THREE.Float32BufferAttribute(color,3));
  const mesh=new THREE.Mesh(geo,new THREE.ShaderMaterial({
    uniforms,
    vertexShader:`
      uniform float roots;
      attribute vec3 tint;
      varying vec3 shade;
      void main(){
        shade=tint;
        vec3 p=position;
        p.y-=1.82*(1.-roots);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`varying vec3 shade;void main(){gl_FragColor=vec4(shade,1.);}`,
  }));
  mesh.name='Tree roots';
  group.add(mesh);
}

function drift(group,mobile,uniforms) {
  const random=sampler(3141);
  const data=[];
  const count=mobile?1060:2420;
  for(let i=0;i<count;i++)data.push(random(),random(),random());
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(data,3));
  const viewHeight={value:768};
  const mat=new THREE.ShaderMaterial({
    uniforms:{...uniforms,viewHeight},
    transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,
    vertexShader:`
      uniform float time, pulse, launch, roots, viewHeight, light;
      varying float sparkle, amp;
      varying vec3 tint;
      void main(){
        float orbit=position.x;
        float r=.22+3.35*sqrt(position.x);
        float a=6.2832*(r*.224+floor(4.*position.y)*.25)+position.z*.28;
        float age=fract(.21*time+position.y*17.);
        a+=time*(.29+.17*orbit)+1.58*launch;
        a+=(fract(position.y*4.)-.5)*(.18+.45*orbit);
        float rise=step(.82,position.z)*age*age*(.92+.54*position.x);
        float y=.195+.074*cos(a*3.+time)+.16*position.z+rise;
        r*=1.-.69*launch;
        vec3 p=vec3(r*sin(a),y+.53*launch*position.y,r*.79*cos(a));
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        sparkle=pow(position.y,5.);
        float flicker=.55+.45*sin(time*(.94+position.z*2.)+position.y*78.);
        amp=(.38+.57*flicker+.21*pulse)*(.72-.16*roots+launch*.48);
        amp*=mix(1.,.3+.7*light,roots);
        amp*=smoothstep(.2,1.9,-mv.z)*(1.-smoothstep(.66,1.,rise));
        tint=mix(vec3(1.,.19,.44),vec3(1.,.66,.21),smoothstep(.33,.83,position.z));
        gl_PointSize=clamp((.021+.134*sparkle)*viewHeight*projectionMatrix[1][1]*.5/max(.1,-mv.z),1.62,62.);
      }`,
    fragmentShader:`
      varying float sparkle,amp;varying vec3 tint;
      void main(){
        vec2 p=abs(gl_PointCoord*2.-1.);
        float d=length(p);
        float halo=pow(max(0.,1.-d),3.);
        float core=1.-smoothstep(.03,.26+.23*(1.-sparkle),d);
        float rays=sparkle*pow(max(0.,1.-min(p.x,p.y)*14.),3.)*max(0.,1.-d);
        float a=amp*(core+.55*halo+.74*rays);
        if(a<.008)discard;
        gl_FragColor=vec4(tint+core*.11,min(1.,a));
      }`,
  });
  const starDust=new THREE.Points(geo,mat);
  const size=new THREE.Vector2();
  starDust.onBeforeRender=renderer=>{viewHeight.value=renderer.getDrawingBufferSize(size).y};
  starDust.name='Rose gold spiral';
  starDust.frustumCulled=false;
  starDust.renderOrder=2;
  group.add(starDust);
}

export function createGround(scene,{mobile=false,shadows=[]}={}) {
  const group=new THREE.Group();
  group.name='Winter peninsula';
  const uniforms={
    time:{value:0},pulse:{value:0},light:{value:0},roots:{value:0},launch:{value:0},
  };
  const shrubs=[
    [-3.54,.25,1.08],[-3.9,.82,.65],[-3.32,1.08,.49],
    [3.47,-.68,.83],[3.87,-.92,1.36],[3.23,-1.2,.61],
    [-2.78,-3.31,1.33],[3.72,-4.26,1.05],
  ].map(([x,z,s])=>({x,z,s}));
  const random=sampler(993);
  for(let i=0;i<46;i++){
    const z=-5.5-17.84*(Math.floor(i/4)+random()*.73)/11;
    const [a,b]=bank(z);
    const k=.086+.22*random();
    const x=a+(b-a)*(Math.floor(i/4)%2?k:1-k);
    if(hypot(x,z)>24.55)continue;
    shrubs.push({x,z,s:.43+random()**1.5*(.96+smooth(-9,-21,z)*1.62)});
  }
  snowMesh(group,mobile,uniforms,shadows,shrubs);
  shoreline(group);
  saplings(group,shrubs);
  trunk(group,uniforms);
  drift(group,mobile,uniforms);
  scene.add(group);
  return {
    group,
    update({time=0,pulse=0,t=-1,growth=0,light=0}) {
      const launch=smooth(0,2.57,t)*(1-smooth(2.57,4.18,t));
      uniforms.time.value=time;
      uniforms.pulse.value=pulse;
      uniforms.light.value=max(launch,smooth(0,.29,light));
      uniforms.roots.value=smooth(0,.112,growth);
      uniforms.launch.value=launch;
    },
  };
}
