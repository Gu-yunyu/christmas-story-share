import { smooth, clamp, cues } from './score.js';

export const tau = Math.PI * 2;
export function random(i) {
  const x = Math.sin(i*71.921+13.27)*4183.682;
  return x-Math.floor(x);
}
export function shine(ctx,x,y,r,col='#ffb086',alpha=1) {
  if(r<=0 || alpha<=0) return;
  ctx.save();
  ctx.globalAlpha*=clamp(alpha);
  const grd = ctx.createRadialGradient(x,y,0,x,y,r);
  grd.addColorStop(0,col);grd.addColorStop(.24,col+'85');
  grd.addColorStop(.55,col+'36');grd.addColorStop(1,col+'00');
  ctx.fillStyle=grd;
  ctx.fillRect(x-r,y-r,2*r,2*r);
  ctx.restore();
}
export function glint(ctx,x,y,r,alpha=1,col='#ffd09f') {
  if(r<.3||alpha<=0) return;
  ctx.save();
  ctx.globalAlpha *= clamp(alpha);
  shine(ctx,x,y,r*1.15,col,.47);
  ctx.translate(x,y);
  ctx.fillStyle='#fff6df';
  ctx.beginPath();
  ctx.moveTo(0,-r);
  for(let j=0;j<4;j++) {
    ctx.quadraticCurveTo(r*.046,-r*.049,r*(j%2?1:.82),0);
    ctx.rotate(Math.PI*.5);
  }
  ctx.fill();
  ctx.beginPath();ctx.arc(0,0,r*.17,0,tau);ctx.fill();
  ctx.restore();
}

export function shootingStars(ctx,w,h,s) {
  const {time,t} = s;
  const u=Math.min(w,h);
  ctx.save();
  ctx.globalCompositeOperation='lighter';
  const shower=smooth(cues.points,cues.points+1.2,t)*(1-smooth(cues.awake-1.2,cues.awake,t));
  for(let i=0;i<16;i++) {
    if(i>1 && !shower) break;
    const speed=i<2?12:4.6;
    const p=((time+speed*random(223+i))%speed);
    if(p>1.18) continue;
    const x=w*(random(90+i)*1.1-.19)+u*.45*p,y=h*(.31*random(42+i)-.03)+u*.205*p;
    const size=u*(.135+.16*random(i+10));
    const grad=ctx.createLinearGradient(x,y,x-size,y-size*.46);
    grad.addColorStop(0,'#fffce6');grad.addColorStop(.3,'#ffc8c78a');grad.addColorStop(1,'#ffbaff00');
    ctx.globalAlpha=(i>1?shower:.85)*Math.sin(Math.PI*p/1.18);
    ctx.strokeStyle=grad;
    ctx.lineWidth=Math.max(.7,u*.0014);
    ctx.beginPath();ctx.moveTo(x-size,y-size*.46);ctx.lineTo(x,y);ctx.stroke();
    glint(ctx,x,y,.009*u);
  }
  ctx.restore();
}

export function streak(ctx,path,p,unit,alpha=1,span=.28) {
  ctx.save();
  const [x,y]=path(p);
  ctx.fillStyle='#ffe8ab';
  for(let j=0;j<115;j++){
    const k=j/115;
    const [a,b]=path(Math.max(0,p-k*span));
    ctx.globalAlpha=clamp((1-k)*alpha*.82);
    const size=unit*.003*(1-k*.6);
    ctx.fillRect(a-size*.5,b-size*.5,size,size);
    const spread=unit*.04*k;
    ctx.fillRect(a+spread*(random(j)-.5),b+spread*(random(j+121)-.5),size*.66,size*.66);
  }
  ctx.globalAlpha=clamp(alpha);
  shine(ctx,x,y,unit*.065,'#ff9162',.48);
  glint(ctx,x,y,unit*.031);
  ctx.restore();
}

