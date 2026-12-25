import { beat, cues, range, smooth } from './score.js';

const noise=seed=>{
  const n=Math.sin(seed*76.45+7.8)*3432.937;
  return n-Math.floor(n);
};

// Every shared edge is evaluated from the same boundary function. Resizing
// changes tile proportions without adding holes or duplicating a photograph.
export function collage(width,height,count) {
  if(!count || width<=0 || height<=0)return [];
  const rotated=height>width;
  const [w,h]=rotated?[height,width]:[width,height];
  const columns=Math.min(count,Math.max(1,Math.round(Math.sqrt(count*w/h/1.29))));
  const boundaries=Array.from({length:columns+1},(_,i)=>{
    const variation=i===0||i===columns?0:1;
    const position=(i+(noise(i+18)-.5)*.27*variation)/columns;
    const shear=variation*(noise(i*46)-.5)*.45/columns;
    return y=>(position+shear*(y-.5))*w;
  });
  const parts=[];
  const position=(x,y)=>rotated?[y*h,x]:[x,y*h];
  for(let i=0;i<columns;i++){
    const rows=Math.round(count*(i+1)/columns)-Math.round(count*i/columns);
    let a=0,b=0;
    for(let j=1;j<=rows;j++){
      const shift=(noise(15+i*28+j)-.5)*.45;
      const tilt=(noise(1+i*14+j)-.5)*.34;
      const c=j===rows?1:(j+shift-tilt/2)/rows;
      const d=j===rows?1:(j+shift+tilt/2)/rows;
      const points=[position(boundaries[i](a),a),position(boundaries[i+1](b),b),
        position(boundaries[i+1](d),d),position(boundaries[i](c),c)];
      const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
      const x=Math.min(...xs),y=Math.min(...ys);
      parts.push({points,x,y,w:Math.max(...xs)-x,h:Math.max(...ys)-y});
      a=c;b=d;
    }
  }
  let stride=Math.ceil(count*.56);
  const gcd=(a,b)=>b?gcd(b,a%b):a;
  while(gcd(count,stride)!==1)stride++;
  return parts.map((_,i)=>parts[(Math.floor(count*.35)+i*stride)%count]);
}

// Groups begin on the same 120-beat grid as the original album. Long
// solitary portraits finish assembling early and spend their remaining time
// in a gentle close-up, instead of stretching the assembly for many seconds.
export function albumFrame(plan,t) {
  const length=plan.groups.length;
  if(!length)return {index:0,indices:[],done:true,enter:0,leave:0,fraction:0};
  const at=i=>cues.album+beat*Math.round(120*i/length);
  if(t>=cues.full)return {index:length,indices:[],done:true,enter:1,leave:1,fraction:1};
  let index=0;
  while(index<length-1&&t>=at(index+1))index++;
  const start=at(index),end=at(index+1),elapsed=Math.max(0,t-start),duration=end-start;
  const assembly=Math.min(1.25,duration*.31),exit=Math.min(1.05,duration*.25);
  return {index,indices:plan.groups[index],start,end,duration,elapsed,
    fraction:range(start,end,t),enter:smooth(0,assembly,elapsed),
    leave:smooth(duration-exit,duration,elapsed),done:false};
}

export function photoRegions(width,height,count) {
  if(count<2)return [{x:0,y:0,w:width,h:height}];
  const gap=Math.min(width,height)*.025;
  if(width>=height)return [
    {x:width*.02,y:height*.05,w:width*.48-gap/2,h:height*.9},
    {x:width*.5+gap/2,y:height*.05,w:width*.48-gap/2,h:height*.9},
  ];
  return [
    {x:width*.035,y:height*.04,w:width*.93,h:height*.46-gap/2},
    {x:width*.035,y:height*.5+gap/2,w:width*.93,h:height*.46-gap/2},
  ];
}
