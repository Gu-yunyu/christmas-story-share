import { range, clamp, smooth, cues, mix } from './score.js';
import { glint, shine, random, streak, tau } from './sky.js';

// A star-cut enamel pendant. Each ridge separates two facets of the ruby.
// Both the invitation and the treetop are rendered from this same master.
function enamel() {
  const c = document.createElement('canvas');
  c.width = c.height = 768;
  const g=c.getContext('2d');
  g.translate(384,384);
  g.scale(3.53,3.53);
  const star=(k,s=1)=>{
    const angle=tau*k/10;
    const r=(k%2?43:100)*s;
    return [Math.sin(angle)*r,-Math.cos(angle)*r];
  };
  const outline=s=>{
    g.beginPath();
    for(let i=0;i<10;i++)g.lineTo(...star(i,s));
    g.closePath();
  };
  function fill(colors,a,b) {
    const gradient=g.createLinearGradient(...a,...b);
    colors.forEach((c,i)=>gradient.addColorStop(i/(colors.length-1),c));
    g.fillStyle=gradient;
    g.fill();
  }
  const gold=['#ad4513','#ffe79a','#ffffcf','#b56a1a','#ffe08d','#fffcc9','#d57e25','#fffaa7'];
  g.lineJoin='round';
  g.strokeStyle='#ffcf79';
  g.lineWidth=2;
  g.translate(0,3);
  outline(1.025);
  fill(gold,[-55,-70],[51,62]);
  g.stroke();
  g.translate(0,-3);
  outline(1.01);
  fill(gold,[-40,-96],[21,85]);
  g.strokeStyle='#ffeba7';g.stroke();
  outline(.921);g.fillStyle='#910c0c';g.fill();
  const light=['#ff6642','#ed1318','#ff5635','#bd000c','#e6230b','#ff4027','#a3000b','#fa1213','#dd0011','#ff8a4e'];
  const dark=['#de0711','#78000c','#ed1010','#830010','#be000a','#f10e10','#6d0012','#d50616','#a80111','#f63527'];
  for(let i=0;i<10;i++){
    const a=star(i,.906),b=star(i+1,.906);
    g.beginPath();
    g.moveTo(0,0);g.lineTo(...a);g.lineTo(...b);g.closePath();
    fill([dark[i],light[i],dark[i]],[0,0],i%2?b:a);
    g.strokeStyle=dark[i];g.lineWidth=.35;g.stroke();
  }
  for(let i=0;i<10;i+=2){
    g.beginPath();g.moveTo(...star(i,.914));g.lineTo(0,0);
    g.lineWidth=.85;g.strokeStyle='#ffd68f7a';g.stroke();
  }
  outline(.934);g.strokeStyle='#ffdf74';g.lineWidth=1.85;g.stroke();
  // Hand-set raised gold strokes of 八一, kept legible even at treetop scale.
  g.save();
  // 八 sits above 一. Outlined paths keep the small crown independent of fonts.
  const august=new Path2D(
    'M-13 -26L-3 -24Q-5 -7 -21 3L-26 0Q-15 -12 -13 -26Z '+
    'M1 -27L10 -29Q13 -11 26 -3L19 4Q4 -8 1 -27Z '+
    'M-24 12L14 12L20 8L25 13L25 21H-24Z'
  );
  g.strokeStyle='#860414';g.lineWidth=3;g.stroke(august);
  g.shadowColor='#76050f';g.shadowBlur=5;g.shadowOffsetY=5;
  const type=g.createLinearGradient(0,-28,0,23);
  type.addColorStop(0,'#fff5aa');type.addColorStop(.36,'#ffd33d');type.addColorStop(.5,'#fffd9d');type.addColorStop(1,'#ffb31e');
  g.fillStyle=type;g.fill(august);
  g.restore();
  return c;
}
const master=enamel();

function badge(g,x,y,r,time) {
  g.save();
  g.translate(x,y);
  g.scale(1-.038*(1+Math.cos(time*1.12)),1);
  g.rotate(.028*Math.sin(time*1.4));
  shine(g,0,0,r*1.85,'#fd5a38',.45);
  g.drawImage(master,-r*1.087,-r*1.087,2.174*r,2.174*r);
  glint(g,0,-r,r*.28,.56+.37*Math.sin(time*3));
  glint(g,-r*.85,-r*.29,r*.19,.51+.41*Math.cos(time*2));
  g.restore();
}

function orbit(g,x,y,size,t,speed,front) {
  g.save();
  g.translate(x,y);
  g.globalCompositeOperation='lighter';
  for(let j=0;j<3;j++){
    g.save();
    g.rotate([-.37,.47,-.025][j]+.065*Math.sin(t*.45+j));
    const a=size*[1,.94,1.12][j],b=size*[.21,.238,.27][j];
    const phase=(t*(1.37+j*.37)+j*2.5+speed*16)%tau;
    const half=front?1:0;
    const path=k=>[a*Math.cos(k),b*Math.sin(k)];
    const line=g.createLinearGradient(-a,0,a,0);
    line.addColorStop(0,'#ffaf48');line.addColorStop(.5,front?'#ffb35963':'#fab55ca8');line.addColorStop(1,'#ffde9d');
    g.globalAlpha=.8;
    g.strokeStyle=line;
    g.lineWidth=Math.max(.6,size*.005);
    g.beginPath();g.ellipse(0,0,a,b,0,half*Math.PI,(half+1)*Math.PI);g.stroke();
    for(let k=0;k<88;k++){
      const u=Math.PI*(k/88+half);
      const [xx,yy]=path(u);
      const z=random(k+j*52);
      const r=size*(.0016+z*.0043);
      g.globalAlpha=.47+.41*Math.sin(3*t+k);
      g.fillStyle='#ffe7aa';
      g.fillRect(xx,yy+.047*size*(random(k+903*j)-.5),r,r);
    }
    for(let k=0;k<94;k++){
      const q=k/94, u=phase-q*1.68;
      if((Math.sin(u)<0)!==front)continue;
      const [xx,yy]=path(u);
      const r=size*.011*(1-q*.8);
      g.globalAlpha=.8*(1-q)**2;
      g.fillStyle='#ffd190';
      g.beginPath();g.arc(xx,yy,r,0,tau);g.fill();
      g.fillRect(xx,yy+.125*size*q*(random(k)-.5),r,r);
    }
    if ((Math.sin(phase)<0)===front){
      const [xx,yy]=path(phase);
      g.globalAlpha=1;
      shine(g,xx,yy,size*.17,'#ff9948',.93);
      glint(g,xx,yy,size*.091,1);
      glint(g,xx,yy,size*.043,1);
    }
    g.restore();
  }
  g.restore();
}

export function jewel(g,w,h,s) {
  const {t,time,growth,tip,base,meet}=s;
  const u=Math.min(w,h);
  const startX=w*.5, startY=h*(w<h?.264:.204)+Math.sin(time*1.32)*u*.007;
  const intro = t < cues.release;
  if(intro) {
    const contract=smooth(0,1.64,t);
    const fly=smooth(1.28,cues.release,t);
    const path=p=>[mix(startX,base.x,p)+u*.32*Math.sin(p*tau+.13)*Math.sin(p*Math.PI),mix(startY,base.y,p)-u*.115*Math.sin(p*tau)];
    const [x,y]=path(fly);
    const scale=(1-contract)*u*(w<h?.249:.169);
    if(fly>0) streak(g,path,fly,u,1,.37);
    const r=(w<h?.106:.079)*u*(1-fly)*(.99+.09*contract);
    if(scale>1)orbit(g,x,y,scale,time,contract,false);
    badge(g,x,y,r,time);
    if(scale>1)orbit(g,x,y,scale,time,contract,true);
    if(t>=0) {
      g.save();g.globalCompositeOperation='lighter';
      const contraction = smooth(.1,2,t);
      for(let i=0;i<630;i++){
        const p=clamp(contraction*1.25-random(i+3373)*.25);
        const radius=(1-p)*u*(.32+.75*random(89+i));
        const a=i*1.21+time*.73+p*3;
        g.fillStyle=i%3?'#ffddb0':'#ffc6e1';
        g.globalAlpha=Math.sin(p*Math.PI)*.67;
        g.fillRect(x+radius*Math.cos(a),y+radius*.58*Math.sin(a),u*.0027,u*.0027);
      }
      g.restore();
    }
  }
  if(t>=cues.release && t<cues.tree+1) {
    g.save();
    g.globalCompositeOperation='lighter';
    const exit=1-smooth(cues.tree,cues.tree+.7,t);
    for(let i=0;i<3;i++){
      const path=p=>{
        const radius=(base.y-tip.y)*.349*(1-p)**.78*smooth(0,.045,p);
        const a=tau*(4.7*p+i/3);
        return [base.x+radius*Math.sin(a),mix(base.y,tip.y,p)+Math.cos(a)*radius*.19];
      };
      streak(g,path,growth,u,exit,.05);
      for(let j=0;j<154;j++){
        const q=j/154;
        const [x,y]=path(Math.max(0,growth-.083*q));
        const r=random(1+i*183+j);
        const d=q*u*.115;
        g.globalAlpha=exit*(1-q)*.8;g.fillStyle=i?'#ffafbc':'#ffdb93';
        g.fillRect(x+(r-.5)*d,y+(random(j-1)-.5)*d,1+r*2,1+r*2);
      }
    }
    g.restore();
  }
  if(meet>.86){
    const scale=smooth(.86,1,meet);
    badge(g,tip.x,tip.y,u*(w<h?.069:.048)*scale,time);
  } else if (t>cues.tree-.55 && t<cues.orbit+7){
    glint(g,tip.x,tip.y,u*.037,(.91+.09*Math.cos(time*3))*smooth(cues.tree-.55,cues.tree,t));
  }
  if(t>=cues.crown && t<cues.lit) {
    const p=range(cues.crown,cues.lit,t);
    g.save();
    g.translate(tip.x,tip.y);
    g.globalCompositeOperation='lighter';
    for(let i=0;i<3;i++) {
      const q=clamp(p-i*.075);
      const radius=u*(.019+.56*(1-(1-q)**2));
      g.globalAlpha=.85*(1-q)**2*smooth(0,.06,q)/(i+1);
      g.strokeStyle=i===1?'#ff9c74':'#ffda86';
      g.shadowBlur=u*.018;
      g.shadowColor='#ff913f';
      g.lineWidth=Math.max(.8,u*.003*(1-q));
      g.beginPath();g.ellipse(0,0,radius,radius*(.68+.14*i),-.08,0,tau);g.stroke();
    }
    g.restore();
  }
  for(const cue of [cues.release,cues.tree,cues.crown]) {
    const p=range(cue,cue+2.9,t);
    if(p<=0 || p>=1) continue;
    const {x,y}=cue===cues.release?base:tip;
    g.save();g.globalCompositeOperation='lighter';
    shine(g,x,y,u*.39,'#ffa378',.94*(1-p)**3);
    for(let k=0;k<523;k++){
      const a=tau*random(k), r=u*(.09+.38*random(-k))*(1-(1-p)**3);
      const px=x+Math.cos(a)*r, py=y+Math.sin(a)*r+u*.16*p*p;
      g.globalAlpha=(1-p)**2;
      if(k%13===0) glint(g,px,py,u*.009);
      else{g.fillStyle=k%2?'#ffe79e':'#ff9abd';g.fillRect(px,py,u*.003,u*.003)}
    }
    g.restore();
  }
}
