import { cues, mix, smooth } from '../score.js';
import { glint, random, shine, tau } from '../sky.js';
import { skyFov, skyView } from '../returnPath.js';
import { drawShells } from '../fireworks.js';

export const voiceDurations=Object.freeze({
  fireworks:7.4,love:7.8,snow:9,stars:10,portrait:11,letter:30,
});

// Each frame starts with a fresh copy of the final camera and music score.
// Only the temporary shot sees these changes, even if it is interrupted.
export function applyVoiceShot(s,lens,aspect,calm=false) {
  if(!s.voiceEffect || s.t<cues.end)return;
  const {effect,elapsed:t,duration}=s.voiceEffect;
  const left=duration-t;
  if(t<=0 || left<=0)return;
  const fade=smooth(0,.85,Math.min(t,left));
  if(effect==='snow') {
    s.extraSnow=smooth(0,3.6,t)*smooth(0,2.6,left)*(calm?.45:1);
    s.aurora+=s.extraSnow*.26;
  }
  if(effect==='love')s.dim=.58*fade;
  if(effect==='fireworks')s.dim=.43*fade;
  if(effect==='letter')s.dim=.91*fade;
  if(effect==='portrait'||effect==='stars'||effect==='letter')s.text*=1-fade;
  if(effect!=='stars' && effect!=='portrait')return;

  // With reduced motion, make a cut behind an opaque veil instead of flying.
  const edge=Math.min(t,left);
  const travel=calm?Number(edge>=.72):smooth(0,3.35,edge);
  if(calm){
    s.dim=(1-smooth(0,.72,Math.abs(edge-.72)))/.72;
    s.meet=mix(1,.86,smooth(0,.72,edge));
  }
  if(effect==='stars') {
    const pitch=Math.atan2(lens.ty-lens.y,lens.z);
    lens.z=mix(lens.z,skyView.radius,travel);
    lens.y=mix(lens.y,skyView.height,travel);
    lens.ty=lens.y+lens.z*Math.tan(mix(pitch,skyView.pitch,travel));
    lens.fov=mix(lens.fov,skyFov(calm),travel);
    s.wake=1-smooth(0,1.25,t)+smooth(2.25,4.85,t);
    s.starTrace=calm?0:smooth(2.1,2.4,t)*smooth(5.45,4.85,t);
    s.starFlare=smooth(4,5,t)*smooth(7.6,5.4,t)*(calm?.3:1);
    return;
  }

  // The projected sphere fills 78% of the shorter side even on a narrow
  // phone. Ease in log distance so the final approach never rushes the face.
  const fov=33+10*smooth(1,.5,aspect);
  const tangent=.78*Math.min(1,aspect)*Math.tan(Math.PI*fov/360);
  const distance=.39*Math.hypot(1,1/tangent);
  const start=lens.z-1.96;
  const depth=start*(distance/start)**travel;
  lens.z=1.96+depth;
  lens.y=mix(lens.y,4.2,travel);
  lens.ty=mix(lens.ty,4.2,travel);
  lens.tz=1.96*travel;
  lens.fov=mix(lens.fov,fov,travel);
  lens.focus=mix(lens.focus,depth-.316,smooth(0,.45,travel));
  lens.macro=smooth(.43,1,travel);
  lens.iris=mix(lens.iris,1.12,lens.macro);
  s.portraitReveal=smooth(.66,1,travel);
}

const shells=[
  [1,.22,.29,.19],[1.43,.76,.33,.19],[2.18,.34,.16,.13],
  [2.39,.67,.18,.14],[3.2,.12,.34,.12],[3.34,.86,.29,.13],
  [4.03,.28,.28,.21],[4.03,.72,.29,.22],[4.42,.5,.4,.2],
].map(([time,x,y,r],seed)=>({
  time,x,y,r,seed,heart:seed===8,colour:['#ff91ac','#ffd489','#ffb391'][seed%3],
}));

// Start at the two projected star charts. The pair crosses twice before
// tracing opposite sides of one heart, leaving two long, distinct trails.
function heart(g,w,h,s,t,calm) {
  const unit=Math.min(w,h),r=unit*(w<h?.39:.29),cx=w/2,cy=h*.38;
  const head=calm?1:smooth(0,5.35,t);
  const glow=calm?0:Math.exp(-(((t-5.35)/.56)**2));
  for(const side of [-1,1]){
    const origin=s.starBounds?.[side<0?0:1];
    const ink=side<0?'#afdcff':'#ff9473';
    const path=q=>{
      if(q<.33) {
        const u=q/.33;
        return [mix(origin?.x??(cx+.28*w*side),cx,1-(1-u)**3)+
          side*r*.45*Math.sin(tau*u)*Math.sin(Math.PI*u),
          mix(origin?.y??h*.18,cy-r*.3125,u)+side*r*.17*Math.sin(tau*u)];
      }
      const a=(q-.33)*Math.PI/.67;
      return [cx+side*r*Math.sin(a)**3,
        cy+r*(-13*Math.cos(a)+5*Math.cos(2*a)+2*Math.cos(3*a)+Math.cos(4*a))/16];
    };
    const tail=Math.min(.33,Math.max(0,head-.29));
    const alpha=g.globalAlpha;
    g.lineCap='round';
    g.beginPath();
    for(let i=0;i<=110;i++)g.lineTo(...path(mix(tail,head,i/110)));
    for(const [width,strength] of [[.028,.065],[.009,.24],[.002,.88]]){
      g.lineWidth=Math.max(.8,width*unit);
      g.globalAlpha=alpha*strength;
      g.strokeStyle=ink;
      g.stroke();
    }
    g.fillStyle=ink;
    for(let i=0;i<205;i++){
      const [x,y]=path(mix(tail,head,random(i+22)));
      const d=(.006+.038*random(i+542)**2)*unit;
      const a=random(i+210)*tau+.77*t;
      const size=unit*(.001+.003*random(i+432));
      g.globalAlpha=alpha*(.58+.38*Math.cos(i+2*t));
      if(i%17===0)glint(g,x,y,size*3,.88,ink);
      else g.fillRect(x+d*Math.cos(a),y+d*Math.sin(a),size,size);
    }
    g.globalAlpha=alpha;
    const [x,y]=path(head);
    shine(g,x,y,unit*(.076+.08*glow),ink,.73);
    glint(g,x,y,unit*(.044+.028*glow),1,ink);
  }
}

function shimmer(g,w,h,t,letter) {
  const u=Math.min(w,h);
  for(let i=0;i<96;i++){
    const x=w*random(i+733),v=(random(i+330)+.024*t)%1;
    const y=h*(letter?1-v:.05+.65*v);
    const a=(.5+.5*Math.sin(t*2.33+i))**3*Math.sin(Math.PI*v);
    glint(g,x,y,u*(.004+.017*random(i)**2),a,letter?'#ffaf7d':'#b3dcff');
    if(letter && i%5===0)shine(g,x,y,u*.14,'#ff8d88',a*.18);
  }
}

export function drawVoiceOverlay(g,w,h,s,calm=false) {
  if(!s.voiceEffect || s.t<cues.end)return;
  const {effect,elapsed,duration}=s.voiceEffect;
  const edge=Math.min(elapsed,duration-elapsed);
  if(edge<=0)return;
  if(effect==='fireworks'&&!calm){
    drawShells(g,w,h,elapsed,shells,1.72);
    return;
  }
  g.save();
  g.globalCompositeOperation='lighter';
  g.globalAlpha=smooth(0,.78,edge);
  const t=calm?0:elapsed;
  if(effect==='love')heart(g,w,h,s,t,calm);
  if(effect==='snow'||effect==='letter')shimmer(g,w,h,t,effect==='letter');
  if(effect==='fireworks'){
    for(const {x,y,r,colour} of shells.slice(-3)){
      for(let i=0;i<36;i++){
        const a=tau*i/36,radius=Math.min(w,h)*r*(i%2?.73:1);
        glint(g,w*x+radius*Math.cos(a),h*y+radius*Math.sin(a),radius*.067,.85,colour);
      }
    }
  }
  g.restore();
}

export function drawCharacterOverlay(g,w,h,s,calm=false) {
  const cue=s.characterCue;
  if(!cue || cue.elapsed<0 || cue.elapsed>=6)return;
  const unit=Math.min(w,h),t=cue.elapsed;
  const color=cue.id==='doria'?'#84eaff':'#ffb347';
  g.save();g.globalCompositeOperation='lighter';
  const fade=Math.sin(Math.min(1,t/6)*Math.PI);
  if(cue.id==='doria'){
    g.globalAlpha=.5*fade;
    for(let i=0;i<(calm?24:92);i++){
      const x=w*(.5+.23*Math.sin(i*2.7+t*.5));
      const y=h*(.64-.28*((i/92+t*.12)%1));
      glint(g,x,y,unit*(.006+.008*random(i+t*12)),.6,color);
    }
    g.strokeStyle='#9cecff';g.lineWidth=Math.max(1,unit*.002);
    g.beginPath();g.ellipse(w*.5,h*.63,unit*.18,unit*.055,0,0,tau);g.stroke();
  }else{
    g.globalAlpha=.68*fade;
    for(let i=0;i<(calm?22:86);i++){
      const a=tau*random(i+11)+t*.8;
      const r=unit*(.08+.3*random(i+71))*smooth(0,.8,t);
      glint(g,w*.5+Math.cos(a)*r,h*.69+Math.sin(a)*r*.42,unit*(.006+.008*random(i)),.7,color);
    }
    g.strokeStyle='#ffd279';g.lineWidth=Math.max(1,unit*.002);
    g.beginPath();g.ellipse(w*.5,h*.76,unit*(.1+.08*smooth(2,3,t)),unit*.035,0,0,tau);g.stroke();
  }
  g.restore();
}
