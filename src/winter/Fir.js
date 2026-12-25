import * as THREE from 'three';
import { crystalBall } from './Passage.js';
import { THEMES } from '../config/themes.js';
import { foliage } from './fir/Foliage.js';
import { ornaments } from './fir/Ornaments.js';
import { garland, lights } from './fir/Garland.js';

const clamp = x=>Math.max(0,Math.min(1,x));
const radiusAt = y=>2.65*Math.pow(1-clamp(y/8),.8)+.035;
function seeded(seed=17) {
  let x=seed|0;
  return ()=>{ x^=x<<13; x^=x>>>17; x^=x<<5; return (x>>>0)/4294967296; };
}


export function createFir({mobile=false,photos=[],portrait=photos[0],treePhotos=photos.slice(1),theme=THEMES.pinkGold}={}) {
  const group=new THREE.Group();
  group.name='PearlRoseFir';
  const uniforms={
    time:{value:0},growth:{value:0},pulse:{value:0},
    relight:{value:1},cometPower:{value:0},
    silverStar:{value:new THREE.Vector3()},roseStar:{value:new THREE.Vector3()},
    u_palette:{value:theme.palette.map(c=>new THREE.Vector3(...c))},
  };
  const random=seeded(231217);
  const points=[];
  const shadows=[];
  const spark=(...entry)=>points.push(entry);
  const shared={group,uniforms,random,mobile,radius:radiusAt,spark};
  foliage(shared);
  ornaments({...shared,shadows,photos:treePhotos});
  garland(shared);
  lights({...shared,points});
  const crystal=crystalBall(portrait,uniforms);
  group.add(crystal);
  function update({time=0,growth=1,pulse=0,relight=1,comets=null,cometPower=0}={}) {
    uniforms.time.value=time;
    uniforms.growth.value=clamp(growth);
    uniforms.pulse.value=clamp(pulse);
    uniforms.relight.value=clamp(relight);
    uniforms.cometPower.value=comets ? clamp(cometPower) : 0;
    if(comets){
      uniforms.silverStar.value.copy(comets[0]);
      uniforms.roseStar.value.copy(comets[1]);
    }
    group.visible=growth>.004;
    const swell=clamp((growth*8.6-4.12)/.52);
    crystal.position.y=4.2+Math.sin(time*.8)*.019;
    crystal.scale.setScalar(swell*swell*(3-2*swell));
    crystal.visible=swell>.005;
  }
  update({growth:0});
  function setTheme(theme) {
    theme.palette.forEach((color,i)=>uniforms.u_palette.value[i].set(...color));
  }
  return {group,crystal,update,radiusAt,shadows,setTheme};
}

