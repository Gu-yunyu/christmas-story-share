import { enterFullscreen, exitFullscreen, getFullscreenElement, isFullscreenSupported, setupMobileLandscape } from '../ui/MobileLandscape.js';
import { loadMemories } from './Memories.js';
import { createStage } from './stage.js';
import { jewel } from './jewel.js';
import { fireworks } from './fireworks.js';
import { shootingStars, glint, random } from './sky.js';
import { score, pulseAt, cues, smooth } from './score.js';
import { story } from './story.js';
import { createSettings } from './Settings.js';
import { defaultSettings, normalizeSettings, selectPhotos } from './settingsModel.js';
import { loadSettings, saveSettings } from './settingsStore.js';
import { createVoiceEnding } from './voice/ending.js';
import { drawVoiceOverlay, drawCharacterOverlay } from './voice/effects.js';
import { createDialogue } from './dialogue.js';
import { guideCopy } from './guide.js';
import { readFixedShareSnapshot } from './fixedShare.js';
import './settings.css';

const $ = id => document.getElementById(id);
const viewerMode=import.meta.env.MODE==='viewer'||import.meta.env.VITE_WINTER_VIEWER==='1';
const hasFixedShare=__WINTER_FIXED_SHARE_ENABLED__;
const screen = $('winter'), song = $('song');
// Local review shortcut only. Production always starts with the full song.
const reviewStart=import.meta.env.DEV && location.hash==='#stars' ? cues.scatter : 0;
const title = document.querySelector('h1');
const subtitle = $('subtitle');
let letters=[];
const lights = $('lights').getContext('2d');
const photos = $('memories').getContext('2d');
const mobile = matchMedia('(pointer: coarse)').matches || Math.min(innerWidth,innerHeight)<600;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const stars = [$('cap'),$('aqr')];
let w,h,stage,album,cssWidth,cssHeight;
let running=false, paused=false, suspended=false, silent=false, complete=false, secret=0;
let sceneSeconds=0, playhead=0, last=performance.now(), intro=0;
let alertTimer, starTimer, voice, characterCue=null, dialogue, dialoguePose=null;
const characterUnlocked=new Set();
let newFrame=true;
let config=defaultSettings(story),settings,settingsOpen=false,resumeAfterSettings=false,immersive=false;

function applyVersionThreePolicy(value){
  const next=normalizeSettings(value);
  next.voice.enabled=false;
  next.voice.gesturesEnabled=false;
  next.dialogues.enabled=false;
  next.dialogues.showPendantHint=false;
  return next;
}

function fitCopy() {
  if(!cssWidth || !cssHeight)return;
  for(const [element,width,height] of [[title,.94,.18],[subtitle,.92,.16],
    [document.querySelector('#ending h2'),.94,.13],[$('message'),.91,.105],[$('signature'),.8,.055]]){
    const greeting=element.matches('#ending h2');
    const badgeWidth=greeting?parseFloat(getComputedStyle(document.querySelector('.ending-badge')).width):0;
    const badgeGap=greeting?parseFloat(getComputedStyle($('ending-heading')).columnGap):0;
    const availableWidth=Math.max(1,cssWidth*width-badgeWidth-badgeGap);
    element.style.fontSize='';
    element.style.maxWidth=availableWidth+'px';
    const base=parseFloat(getComputedStyle(element).fontSize);
    // Measure in the unrotated scene, including while its section is hidden.
    const probe=element.cloneNode(true);
    probe.removeAttribute('id');
    Object.assign(probe.style,{position:'absolute',visibility:'hidden',display:'block',
      transform:'none',width:'max-content',maxWidth:availableWidth+'px',whiteSpace:'pre-line',
      fontSize:base+'px',
      fontFamily:getComputedStyle(element).fontFamily,lineHeight:getComputedStyle(element).lineHeight,
      letterSpacing:getComputedStyle(element).letterSpacing,padding:'.23em .35em .08em'});
    screen.append(probe);
    let size=base;
    for(let i=0;i<30 && (probe.offsetHeight>cssHeight*height || probe.scrollWidth>availableWidth+1);i++){
      size*=.93;probe.style.fontSize=size+'px';probe.style.lineHeight='1.34';
    }
    element.style.fontSize=Math.max(7,size)+'px';
    probe.remove();
  }
}

function applyCopy() {
  const copy=config.copy;
  title.textContent=copy.openingTitle;
  document.title=(copy.openingTitle||'To Someone Special')+' · 开启这场雪';
  letters=Array.from(copy.openingSubtitle).map(letter=>{
    const span=document.createElement('span');span.textContent=letter;return span;
  });
  subtitle.replaceChildren(...letters);
  document.querySelector('#ending h2').textContent=copy.english;
  $('ending-heading').hidden=!copy.english.trim();
  $('message').textContent=copy.wish;
  $('signature').textContent=copy.signature;
  $('signature').hidden=!copy.signature;
  screen.dataset.tone=config.tone;
  fitCopy();
}

function memorySources(value) {
  if(!value.photos.length)return story;
  const selected=selectPhotos(value);
  return {customPhotos:true,portrait:selected.portrait?.src??'',
    portraitCaption:selected.portrait?.caption??'',photos:selected.album,treePhotos:selected.tree};
}

async function applySettings(value) {
  const next=applyVersionThreePolicy(value);
  const changed=JSON.stringify(next.photos)!==JSON.stringify(config.photos);
  const images=changed?await loadMemories(memorySources(next)):album;
  if(images.warnings?.length)throw new Error(images.warnings.join(' '));
  // Persist before changing the displayed configuration. A quota failure
  // leaves the previous configuration and scene available to the viewer.
  await saveSettings(next);
  if(changed){
    try {stage.setMemories(images)} catch(error){
      try {await saveSettings(config)} catch {notice('场景更新失败，保存内容也未能回退。请保留导出的配置备份。')}
      throw new Error('照片场景未能更新，请减少照片尺寸后再试。',{cause:error});
    }
  }
  config=next;album=images;
  voice.configure(config.voice,!!album.portrait);
  dialogue?.configure(config.dialogues);
  if(config.voice.enabled||config.voice.gesturesEnabled)void voice.prepare(false);
  stage.setTone(config.tone);
  applyCopy();newFrame=true;
}

function getPlayback() {
  return {time:running?(complete?song.currentTime:playhead):0,
    duration:Number.isFinite(song.duration)?song.duration:cues.end,
    playing:running&&!paused,running,ended:complete};
}

function seek(value) {
  voice?.cancel();
  characterCue=null;characterUnlocked.clear();
  dialogue?.reset();dialoguePose=null;
  const limit=Number.isFinite(song.duration)?song.duration-.01:cues.end;
  const time=Math.max(0,Math.min(limit,Number(value)||0));
  if(!running){
    running=true;paused=true;silent=false;
    $('play').hidden=$('audio').hidden=false;
    $('invitation').inert=true;
  }
  playhead=time;complete=time>=cues.end;
  song.currentTime=time;
  secret=0;clearTimeout(starTimer);$('secret').hidden=true;
  $('invitation').hidden=time>1;
  label('play',paused,'暂停','继续');
  last=performance.now();newFrame=true;
}

function setImmersive(value) {
  immersive=!!value;
  screen.classList.toggle('immersive',immersive);
  if(immersive && !running)notice('开始播放后进入沉浸模式。轻点画面或按 Esc 恢复按钮。');
}

screen.addEventListener('pointerup',event=>{
  if(immersive && running && !settingsOpen && !event.target.closest('button,dialog')){
    setImmersive(false);event.preventDefault();
  }
});

function notice(message) {
  $('notice').hidden=false;
  $('notice').textContent=message;
  clearTimeout(alertTimer);
  alertTimer=setTimeout(()=>$('notice').hidden=true,4400);
}
function resize() {
  newFrame=true;
  const width=screen.clientWidth, height=screen.clientHeight;
  cssWidth=width;cssHeight=height;
  const dpr=Math.min(devicePixelRatio,mobile?2:1.65,Math.sqrt((mobile?1180000:2280000)/(width*height)));
  w=Math.max(1,Math.round(width*dpr));h=Math.max(1,Math.round(height*dpr));
  for(const ctx of [lights,photos]) {
    ctx.canvas.width=w; ctx.canvas.height=h;
  }
  fitCopy();
}

// Reproject button geometry in local stage coordinates. CSS handles the
// mobile quarter-turn as a unit, so pointer and keyboard focus stay aligned.
function alignStars(bounds) {
  stars.forEach((element,index)=>{
    const box=bounds?.[index];
    element.hidden=!box;
    if(!box)return;
    const px=cssWidth/w;
    const py=cssHeight/h;
    element.style.left=box.x*px+'px';
    element.style.top=box.y*py+'px';
    element.style.width=Math.max(44,box.width*px+18)+'px';
    element.style.height=Math.max(44,box.height*py+18)+'px';
  });
}
function label(id,active,on,off) {
  const btn=$(id);
  btn.classList.toggle('active',active);
  btn.title=active?off:on;
  btn.setAttribute('aria-label',btn.title);
}
function playAudio() {
  if(!silent && !paused && !suspended && !settingsOpen) song.play().catch(error=>{
    if(error.name==='AbortError'||paused||suspended)return;
    silent=true;
    notice('音乐暂时无法播放，画面会继续。');
    $('audio').hidden=true;
  });
}
function start() {
  if(!stage) return;
  voice?.cancel();
  characterCue=null;characterUnlocked.clear();
  dialogue?.reset();dialoguePose=null;
  $('begin').blur();
  running=true;
  complete=paused=suspended=silent=false;
  playhead=reviewStart;
  secret=0;
  clearTimeout(starTimer);
  $('secret').hidden=$('ending').hidden=$('replay').hidden=true;
  $('invitation').hidden=false;
  $('invitation').inert=true;
  $('play').hidden=$('audio').hidden=false;
  label('play',false,'暂停','继续');
  song.currentTime=reviewStart;
  last=performance.now();
  playAudio();
}
function pause(value) {
  if(!running) return;
  if(value)voice?.cancel();
  paused=value;
  newFrame=true;
  label('play',paused,'暂停','继续');
  if(paused) song.pause();
  else playAudio();
}
$('begin').onclick=$('replay').onclick=start;
$('play').onclick=()=>pause(!paused);
$('audio').onclick=()=>{
  voice?.cancel();
  song.muted=!song.muted;
  label('audio',song.muted,'静音','取消静音');
};
$('credits').onclick=()=>$('about').showModal();
stars[0].onclick=()=>{secret=1;newFrame=true};
stars[1].onclick=()=>{
  if(secret!==1)return;
  secret=2;
  newFrame=true;
  $('secret').textContent=config.copy.secret;
  $('secret').hidden=false;
  clearTimeout(starTimer);starTimer=setTimeout(()=>$('secret').hidden=true,9000);
};
$('secret').onclick=()=>$('secret').hidden=true;
setupMobileLandscape(document.createElement('button'),$('rotate'),mobile);
$('fullscreen').hidden=!isFullscreenSupported();
$('fullscreen').onclick=()=> getFullscreenElement()?exitFullscreen():enterFullscreen();
for(const event of ['fullscreenchange','webkitfullscreenchange']) {
  document.addEventListener(event,()=>label('fullscreen',!!getFullscreenElement(),'全屏','退出全屏'));
}
window.addEventListener('resize',resize);
new ResizeObserver(resize).observe(screen);
document.addEventListener('visibilitychange',()=>{
  suspended=document.hidden;
  if(suspended)voice?.cancel();
  last=performance.now();
  if(!running || paused)return;
  if(suspended) song.pause(); else playAudio();
});
window.addEventListener('keydown',event=>{
  if(event.code==='Escape' && immersive && !settingsOpen){setImmersive(false);return}
  if(event.target.closest('button,dialog') || !running || event.repeat)return;
  if(event.code==='Space') {event.preventDefault(); pause(!paused)}
  if(event.code==='KeyM') $('audio').click();
});

function invite(g,t) {
  const section=$('invitation');
  if(t>1) {section.hidden=true;return}
  const visible=1-smooth(0,.94,t);
  section.style.opacity=visible;
  const pen=smooth(2.86,5.03,intro);
  title.style.clipPath='inset(0 '+(1-pen)*100+'% 0 0)';
  if(pen>0 && pen<1 && !calm) {
    const ratio=w/screen.clientWidth;
    const x=w*.5+(pen-.5)*title.offsetWidth*ratio;
    const y=title.offsetTop*ratio+Math.sin(pen*56)*title.offsetHeight*.073*ratio;
    g.save();g.globalCompositeOperation='lighter';
    glint(g,x,y,Math.min(w,h)*.032);
    for(let j=0;j<42;j++){
      const k=j/42;
      glint(g,x-k*h*.118,y+(random(j)-.5)*h*.095*k,h*.005*(1-k),.64);
    }
    g.restore();
  }
  letters.forEach((letter,i)=>letter.style.opacity=smooth(4.18+i*.067,4.62+i*.067,intro));
  if(intro>5.25 && !running)$('begin').disabled=false;
}

function flyThrough(ctx,w,h,t) {
  const k=smooth(42.18,cues.glass,t);
  const u=Math.min(w,h);
  ctx.save();
  ctx.translate(w*.5,h*.5);
  ctx.globalCompositeOperation='lighter';
  for(let i=0;i<142;i++){
    const q=(random(91+i)+k*.91)%1;
    const angle=random(177+i)*Math.PI*2;
    const x=Math.sin(angle)*u,y=Math.cos(angle)*u;
    const radius=.18+q*q*.87;
    const tail=radius-.225*k*k*q;
    ctx.strokeStyle=i%2?'#ffd18e':'#ffe5d7';
    ctx.globalAlpha=Math.sin(Math.PI*q)*.85*k;
    ctx.lineWidth=.5+u*.0019*q;
    ctx.beginPath();ctx.moveTo(x*tail,y*tail);ctx.lineTo(x*radius,y*radius);ctx.stroke();
  }
  ctx.restore();
}

function update(now) {
  if(!stage)return;
  const dt=Math.max(0,(now-last)/1000);last=now;
  if((suspended || (paused && !voice.active())) && !newFrame) {
    requestAnimationFrame(update);
    return;
  }
  newFrame=false;
  if(!paused && !suspended){
    sceneSeconds+=dt*(calm?.32:1);
    if(!running) intro+=dt;
    else if(!complete) {
      playhead=silent?playhead+dt:song.currentTime;
      if(playhead>=cues.end)complete=true;
    }
  }
  const t=running?(complete?cues.end:playhead):-1;
  const s=score(t,album.photos.length);
  if(calm) s.aurora*=.3;
  const pulse=running?pulseAt(silent?t:song.currentTime):0;
  s.pulse=calm?pulse*.27:pulse;
  s.time=sceneSeconds;
  s.secret=secret;
  s.voiceEffect=voice.frame(now);
  if(characterCue){
    characterCue.elapsed+=dt;
    if(characterCue.elapsed>=6)characterCue=null;
  }
  s.characterCue=characterCue;
  s.dialoguePose=dialoguePose;
  stage.draw(w,h,s);
  const inAlbum=s.memory>0;
  if(!inAlbum || t<cues.glass+.6 || t>=cues.scatter) {
    lights.clearRect(0,0,w,h);
    if(s.dim>0) {
      lights.fillStyle='rgba(11,6,33,'+(s.dim*.72)+')';
      lights.fillRect(0,0,w,h);
    }
    if(t<cues.tree || t>=cues.scatter)shootingStars(lights,w,h,s);
    if(!calm)fireworks(lights,w,h,s);
    if(!calm && t>=42 && t<cues.glass) flyThrough(lights,w,h,t);
    jewel(lights,w,h,s);
    drawVoiceOverlay(lights,w,h,s,calm);
    drawCharacterOverlay(lights,w,h,s,calm);
    if(!running || !$('invitation').hidden)invite(lights,t);
  }
  photos.canvas.hidden=!inAlbum;
  if(inAlbum) {
    photos.canvas.style.opacity=s.memory;
    photos.clearRect(0,0,w,h);
    album.draw(photos,w,h,s);
  }
  $('flash').style.opacity=s.flash*(calm?.15:1);
  $('ending').hidden=s.text<=0;
  if(s.text>0) $('ending').style.opacity=s.text;
  $('replay').hidden=!complete;
  screen.classList.toggle('has-started',running);
  alignStars(s.starBounds);
  voice.align(complete&&!settingsOpen&&!suspended,s.tip,cssWidth,cssHeight,w,h);
  requestAnimationFrame(update);
}

async function init() {
  song.src=story.music;
  try {
    if(viewerMode&&hasFixedShare){
      const response=await fetch(new URL('./winter/fixed-share.json',document.baseURI),{cache:'no-store'});
      if(!response.ok)throw new Error('固定分享内容未能读取。');
      config=readFixedShareSnapshot(await response.json());
    }
    else if(!viewerMode)config=applyVersionThreePolicy(await loadSettings(story));
    else config=applyVersionThreePolicy(defaultSettings(story));
  } catch(error) {notice('本地设置未能读取，本次使用默认内容。'+error.message)}
  const [images] = await Promise.all([
    loadMemories(memorySources(config)),document.fonts.ready,
  ]);
  album=images;
  resize();
  stage=await createStage($('fir'),album,mobile,calm);
  stage.figuresReady.then(()=>{newFrame=true});
  stage.setTone(config.tone);applyCopy();
  voice=createVoiceEnding({host:screen,song,redraw:()=>{newFrame=true}});
  dialogue=createDialogue({host:screen,onPose:pose=>{dialoguePose=pose;newFrame=true}});
  dialogue.configure(config.dialogues);
  screen.addEventListener('winter-gesture',event=>{
    if(!config.voice.gesturesEnabled || !complete)return;
    const id=event.detail?.kind==='open_palm'?'doria':event.detail?.kind==='fist'?'lubu':null;
    if(!id)return;
    characterUnlocked.add(id);
    characterCue={id,elapsed:0};
    dialogue.setUnlocked(id);
    newFrame=true;
  });
  voice.configure(config.voice,!!album.portrait);
  settings=viewerMode?null:createSettings({
    host:screen,trigger:$('settings'),defaults:()=>applyVersionThreePolicy(defaultSettings(story)),
    getConfig:()=>config,onApply:applySettings,onSeek:seek,onImmersive:()=>setImmersive(true),getPlayback,
    notify:notice,
    features:{voice:false,dialogues:false,share:true},
    getVoiceStatus:voice.status,onPrepareVoice:voice.prepare,
    onOpen(){
      voice.cancel();
      void voice.check();
      resumeAfterSettings=running&&!paused;
      settingsOpen=true;
      if(running)pause(true);
      setImmersive(false);
    },
    onClose(){
      settingsOpen=false;
      if(resumeAfterSettings)pause(false);
      resumeAfterSettings=false;newFrame=true;
    },
  });
  $('settings').hidden=viewerMode;
  const guide=$('guide');
  guide.hidden=false;
  guide.onclick=()=>{
    const dialog=document.getElementById('about');
    dialog.querySelector('.guide-content')?.remove();
    const p=document.createElement('p');p.className='guide-content';p.style.whiteSpace='pre-wrap';p.textContent=guideCopy(config);dialog.prepend(p);dialog.showModal();
  };
  if(album.warnings?.length)notice(album.warnings.join(' '));
  screen.classList.add('ready');
  last=performance.now();
  requestAnimationFrame(update);
}
function disposeStage() {
  voice?.dispose();
  stage?.dispose();
  stage=null;
}
window.addEventListener('pagehide',event=>{if(event.persisted)voice?.cancel();else disposeStage()});
if(import.meta.hot)import.meta.hot.dispose(disposeStage);
init().catch(error=>{
  console.error(error);
  screen.classList.add('ready');
  $('invitation').hidden=true;
  $('notice').hidden=false;
  $('notice').textContent='雪景未能载入。请检查本地资源和浏览器的 WebGL 2 支持，刷新后重试。';
});
