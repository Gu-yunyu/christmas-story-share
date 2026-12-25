import { bar, beat, clamp } from './score.js';
import { tau, random, shine, glint } from './sky.js';

const colours=['#ff8caa','#ffcb75','#dba5ff','#ffaf88','#f5ebff'];
// The last sixteen bars move from individual shells to paired volleys.
const score=[];
for(let i=0;i<=64;i++){
  const count=i===64?5:i>=56&&i%2===0?2:i>=48?1:i>=32&&i%2===0?2:i%4===0?2:0;
  for(let j=0;j<count;j++) {
    const seed=score.length;
    score.push({time:bar(80)+beat*i,
      x:i===64?.115+j*.191:(j===0?(.09+.294*random(seed+449)):(.64+.26*random(seed+449))),
      y:.115+.285*random(seed+143),r:.09+.124*random(seed+329),colour:colours[seed%5],
      heart:i===16||i===48||i===64&&j===2,seed});
    if(j===0&&count===1&&seed%2)score[seed].x=1-score[seed].x;
  }
}

export function fireworks(g,w,h,{t}) {
  if(t<bar(80)-1 || t>bar(96)+3)return;
  drawShells(g,w,h,t,score);
}

export function drawShells(g,w,h,t,shells,gain=1) {
  const u=Math.min(w,h);
  g.save();g.globalCompositeOperation='lighter';
  for(const shell of shells) {
    const dt=t-shell.time;
    if(dt<-.92 || dt>2.85)continue;
    const x=shell.x*w,y=shell.y*h;
    const r=shell.r*u;
    if(dt<0 && shell.time===bar(80))continue;
    if(dt<0){
      const q=-dt/.92;
      const y0=y+(h*.66-y)*q*q;
      glint(g,x,y0,u*.014);
      const trail=g.createLinearGradient(x,y0,x,y0+u*.113);
      trail.addColorStop(0,'#ffefbe');trail.addColorStop(1,'#ff9d6200');
      g.fillStyle=trail;g.fillRect(x,y0,1.3,u*.113);
      continue;
    }
    const fade=clamp(1-dt/2.85);
    const flash=Math.exp(-dt*5);
    shine(g,x,y,u*.25,shell.colour,.9*flash);
    shine(g,x,h*.726,u*.155,shell.colour,.2*fade**2);
    glint(g,x,y,u*.041,flash);
    const petals=shell.heart?105:87;
    for(let k=0;k<petals;k++){
      const z=k+shell.seed*161;
      const a=tau*k/petals+.048*random(z);
      const depth=shell.heart?1:.24+.78*Math.sqrt(random(-z));
      const radius=r*depth;
      const dx=radius*(shell.heart?Math.sin(a)**3:Math.cos(a));
      const dy=radius*(shell.heart?(-13*Math.cos(a)+5*Math.cos(a*2)+2*Math.cos(a*3)+Math.cos(a*4))/16:Math.sin(a));
      const vel=1.74+random(z+29)*.93;
      const brightness=clamp(gain*clamp(fade*1.34-random(z)*.35)*(.82+.17*Math.sin(18*dt+z)));
      if(brightness<.02)continue;
      const hue=k%4?shell.colour:'#fff2cc';
      g.strokeStyle=hue;
      g.fillStyle=hue;
      for(let j=0;j<4;j++){
        const age=Math.max(0,dt-j*.058);
        const p=1-Math.exp(-age*vel);
        const fx=x+dx*p,fy=y+dy*p+u*.052*age*age;
        if(!j){
          g.globalAlpha=brightness;
          if(k%6===0)glint(g,fx,fy,u*.009*Math.sqrt(gain));
          else g.fillRect(fx,fy,u*.0024*gain,u*.0024*gain);
        }
        const prev=Math.max(0,age-.058);
        const old=1-Math.exp(-prev*vel);
        g.globalAlpha=brightness*.83*(1-j/4)**1.6;
        g.lineWidth=Math.max(.57,u*.0024*(1-j/4))*gain;
        g.beginPath();g.moveTo(fx,fy);g.lineTo(x+dx*old,y+dy*old+u*.052*prev*prev);g.stroke();
      }
    }
    g.globalAlpha=1;
  }
  g.restore();
}
