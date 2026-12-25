import { voiceTriggers, VOICE_EFFECT_LABELS } from '../settingsModel.js';
import { voiceDurations } from './effects.js';
import { createRecognizer } from './recognizer.js';
import { createGestureController } from './gestures.js';
import { createOffline } from './offline.js';
import './ending.css';

const reasons={
  denied:'没有获得麦克风权限。可以直接选一份惊喜。',
  miss:'星星没听清，再说一次好吗？',
  unsupported:'这里无法使用麦克风，可以直接点选。',
  unavailable:'麦克风暂时不可用，可以直接点选。',
  model:'语音模型暂时不可用，可以直接点选。',
  touch:'选一份藏在星光里的惊喜。',
};

function bindHold(button,activate) {
  let press;
  function cancel() {
    if(!press)return;
    clearTimeout(press.timer);
    const id=press.id;
    press=null;
    button.classList.remove('holding');
    if(id!=null && button.hasPointerCapture(id))button.releasePointerCapture(id);
  }
  function begin(id,x,y) {
    if(press||button.hidden)return;
    button.classList.add('holding');
    press={id,x,y,timer:setTimeout(()=>{
      cancel();
      if(!button.hidden&&!document.hidden)activate();
    },2000)};
  }
  button.oncontextmenu=event=>event.preventDefault();
  button.onpointerdown=event=>{
    if(!event.isPrimary||event.button!==0||press)return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    begin(event.pointerId,event.clientX,event.clientY);
  };
  button.onpointermove=e=>{
    if(press?.id===e.pointerId && Math.hypot(e.clientX-press.x,e.clientY-press.y)>18)cancel();
  };
  button.onpointerup=button.onpointercancel=button.onlostpointercapture=e=>{
    if(press?.id===e.pointerId)cancel();
  };
  button.onkeydown=e=>{
    if(e.key!==' '&&e.key!=='Enter')return;
    e.preventDefault();
    if(!e.repeat)begin(null);
  };
  button.onkeyup=e=>{if(press?.id===null&&(e.key===' '||e.key==='Enter'))cancel()};
  button.onblur=cancel;
  return cancel;
}

export function createVoiceEnding({host,song,redraw}) {
  const recognizer=createRecognizer(song);
  // Avoid allocating the 128 MiB WASM heap alongside the opening scene on
  // memory-constrained phones. Cache the model but leave loading opt-in.
  const limited=navigator.deviceMemory>0&&navigator.deviceMemory<=2;
  let offlineStatus,disposed=false,options,triggers=[],shot,started,deadline,gesturePausedForEffect=false,gestureResumeTimer;
  const offline=createOffline(value=>offlineStatus=value,()=>!!options&&(options.enabled||options.gesturesEnabled));
  const gestureVideo=document.createElement('video');
  gestureVideo.id='voice-gesture-video';
  gestureVideo.hidden=true;
  gestureVideo.muted=true;
  gestureVideo.playsInline=true;
  host.append(gestureVideo);
  let gesture;
  const star=document.createElement('button');
  star.id='voice-star';
  star.hidden=true;
  star.setAttribute('aria-label','长按树顶红星两秒，开启语音彩蛋');
  const layer=document.createElement('div');
  layer.id='voice-night';
  layer.hidden=true;
  layer.innerHTML='<div class="voice-invite">'+
    '<div class="voice-halo" aria-hidden="true"><i></i><i></i><i></i></div>'+
    '<p class="voice-line"><span>有些秘密，只有说出来，</span><span>星星才能听见。</span></p>'+
    '<p class="voice-hint" role="status"></p>'+
    '<div class="voice-choices"></div>'+
    '<div class="voice-actions"><button class="voice-start-voice">语音识别</button>'+
    '<button class="voice-start-gesture">手势识别</button>'+
    '<button class="voice-retry" hidden>再听一次</button>'+
    '<button class="voice-touch">改用点选</button></div>'+
    '<p class="voice-privacy">声音和摄像头仅在本机处理，不上传、不录制、不保存</p></div>'+
    '<div class="voice-sensors" aria-label="本机识别状态">'+
    '<p class="voice-sensor"><span>声音</span><span class="voice-mic-status" role="status">等待麦克风授权</span></p>'+
    '<p class="voice-sensor"><span>手势</span><span class="voice-camera-status" role="status">等待摄像头授权</span></p>'+
    '<div class="voice-gesture-ring" role="progressbar" aria-label="手势稳定进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"></div></div>'+
    '<article class="voice-letter" tabindex="0" aria-label="隐藏信件" hidden></article>'+
    '<button class="voice-close" aria-label="返回结尾">×</button>';
  host.append(star,layer);
  const find=key=>layer.querySelector('.voice-'+key);
  const hint=find('hint'), choices=find('choices'), letter=find('letter');
  const micStatus=find('mic-status'),cameraStatus=find('camera-status'),gestureRing=find('gesture-ring');
  const touch=find('touch'), retry=find('retry'), voiceStart=find('start-voice'),gestureStart=find('start-gesture'), close=find('close');
  const abortHold=bindHold(star,listen);
  const active=()=>!layer.hidden;
  gesture=createGestureController({
    video:gestureVideo,
    onState:({state,detail})=>{
      const messages={requesting:'正在请求摄像头权限…',active:'摄像头就绪，手势识别中。',paused:'手势识别暂停。',idle:'摄像头已关闭。',error:'摄像头不可用，声音识别和点选仍可使用。'};
      cameraStatus.textContent=messages[state]|| (typeof detail==='string'?detail:'摄像头状态已更新。');
    },
    onProgress:({gesture:kind,progress,remaining})=>{
      const amount=Math.max(0,Math.min(1,Number(progress)||0));
      gestureRing.style.setProperty('--gesture-progress',String(amount));
      gestureRing.setAttribute('aria-valuenow',String(Math.round(amount*100)));
      if(kind){
        cameraStatus.textContent=kind==='open_palm'?'已识别张开手掌。':'已识别握紧拳头。';
        gesture.pause();gesturePausedForEffect=true;
        clearTimeout(gestureResumeTimer);
        gestureResumeTimer=setTimeout(()=>{
          gesturePausedForEffect=false;
          if(active()&&!document.hidden)gesture.resume();
        },6000);
        host.dispatchEvent(new CustomEvent('winter-gesture',{detail:{kind}}));
      }else if(amount>0)cameraStatus.textContent='手势稳定确认中 · '+Math.round(amount*100)+'%';
      else if(remaining!=null&&gesture.active)cameraStatus.textContent='摄像头就绪 · 剩余 '+Math.ceil(remaining/1000)+' 秒';
    },
  });

  function cancel() {
    abortHold();
    recognizer.cancel();
    gesture.stop('cancelled');
    if(!active())return;
    micStatus.textContent='麦克风已关闭';
    cameraStatus.textContent='摄像头已关闭';
    const restore=layer.contains(document.activeElement);
    shot=null;
    layer.hidden=true;
    delete layer.dataset.effect;
    host.classList.remove('voice-open');
    letter.textContent='';
    deadline=0;
    redraw();
    if(restore && !star.inert)requestAnimationFrame(()=>star.focus({preventScroll:true}));
  }

  function play(effect) {
    recognizer.cancel();
    micStatus.textContent='麦克风已释放';
    if(!triggers.some(t=>t.effect===effect))return cancel();
    started=performance.now();
    const isLetter=effect==='letter';
    shot={effect,elapsed:0,duration:isLetter?Math.max(voiceDurations.letter,options.letter.length*.33):voiceDurations[effect]};
    layer.dataset.effect=effect;
    find('invite').hidden=true;
    letter.hidden=!isLetter;
    if(isLetter){
      letter.textContent=options.letter;
      letter.scrollTop=0;
      letter.focus({preventScroll:true});
    }else close.focus({preventScroll:true});
    redraw();
  }

  function choose(reason) {
    recognizer.cancel();
    deadline=0;
    layer.dataset.state='choose';
    hint.textContent=reasons[reason];
    micStatus.textContent=reason==='denied'?'麦克风权限已拒绝':reason==='model'?'语音模型不可用':'麦克风未识别';
    choices.hidden=false;
    retry.hidden=reason==='unsupported';
    voiceStart.hidden=gestureStart.hidden=true;
    touch.hidden=true;
    (choices.firstElementChild||close).focus({preventScroll:true});
  }
  function listen(retryRequest=false) {
    if(disposed||!triggers.length)return;
    document.getElementById('secret').hidden=true;
    star.hidden=true;
    layer.hidden=false;
    host.classList.add('voice-open');
    layer.dataset.state='asking';
    find('invite').hidden=false;
    letter.hidden=choices.hidden=retry.hidden=true;
    touch.hidden=false;
    voiceStart.hidden=!options.enabled;
    gestureStart.hidden=!options.gesturesEnabled;
    hint.textContent='请选择一种识别方式。语音和手势可以分别使用，互不等待。';
    micStatus.textContent=options.enabled?'等待点击「语音识别」':'语音识别已关闭';
    cameraStatus.textContent=options.gesturesEnabled?'等待点击「手势识别」':'手势识别已关闭';
    gestureRing.style.setProperty('--gesture-progress','0');
    gestureRing.setAttribute('aria-valuenow','0');
    layer.style.setProperty('--sound','0');
    touch.focus({preventScroll:true});
    retry.textContent='再听一次';
  }
  function startVoice() {
    if(disposed||!options.enabled)return;
    voiceStart.hidden=gestureStart.hidden=true;
    micStatus.textContent='正在请求麦克风权限…';
    recognizer.listen({
      seconds:options.listenSeconds,
      onStart(){
        layer.dataset.state='listening';
        deadline=performance.now()+options.listenSeconds*1000;
        micStatus.textContent='麦克风就绪 · 剩余 '+options.listenSeconds+' 秒';
      },
      onLevel:value=>layer.style.setProperty('--sound',value.toFixed(2)),
      onEnd:(reason,effect)=>{
        micStatus.textContent=reason==='hit'?'已识别语音 · 麦克风已释放':'麦克风已释放';
        effect?play(effect):choose(reason);
      },
    });
  }
  function startGesture() {
    if(disposed||!options.gesturesEnabled)return;
    voiceStart.hidden=gestureStart.hidden=true;
    cameraStatus.textContent='正在请求摄像头权限…';
    void gesture.start();
  }
  touch.onclick=()=>choose('touch');
  retry.onclick=startVoice;
  voiceStart.onclick=startVoice;
  gestureStart.onclick=startGesture;
  close.onclick=cancel;
  function escape(e){
    if(e.key==='Escape' && active()){e.preventDefault();cancel()}
  }
  window.addEventListener('keydown',escape);
  window.addEventListener('blur',abortHold);

  function configure(voice,hasPortrait) {
    options=voice;
    triggers=voiceTriggers(voice,{hasPortrait});
    recognizer.configure(triggers);
    choices.replaceChildren();
    for(const effect of new Set(triggers.map(t=>t.effect))){
      const button=document.createElement('button');
      button.textContent=VOICE_EFFECT_LABELS[effect];
      button.dataset.effect=effect;
      button.onclick=()=>play(effect);
      choices.append(button);
    }
  }
  async function prepare(manual=true) {
    if(!options || (!options.enabled&&!options.gesturesEnabled))return offlineStatus;
    await offline.prepare();
    if(!disposed && (manual||!limited))await recognizer.prepare();
  }
  const background=setTimeout(()=>prepare(false),1200);
  function frame(now) {
    if(shot){
      shot.elapsed=Math.max(0,(now-started)/1000);
      if(shot.elapsed>=shot.duration)cancel();
    }else if(active() && deadline){
      const remaining=Math.ceil((deadline-now)/1000);
      const line=remaining>0?'麦克风识别 · '+remaining+' 秒':'正在辨认你的声音…';
      if(hint.textContent!==line)hint.textContent=line;
    }
    return shot;
  }
  function align(available,tip,width,height,w,h) {
    star.hidden=!available||!tip||active()||!triggers.length;
    if(star.hidden){abortHold();return}
    const diameter=Math.max(48,Math.min(width,height)*(w<h?.17:.12));
    star.style.width=star.style.height=diameter+'px';
    star.style.left=tip.x*width/w+'px';
    star.style.top=tip.y*height/h+'px';
  }
  function dispose() {
    disposed=true;
    clearTimeout(background);
    cancel();
    recognizer.dispose();
    gesture.dispose();
    offline.dispose();
    window.removeEventListener('keydown',escape);
    window.removeEventListener('blur',abortHold);
    layer.remove();star.remove();gestureVideo.remove();
  }
  return {configure,prepare,cancel,frame,align,active,dispose,check:offline.check,
    status:()=>{
      const status={...recognizer.status,offline:offlineStatus};
      if(limited && status.state==='missing' && triggers.length)
        status.detail='为节省内存，默认使用点选。选择「用语音开启」后载入模型。';
      return status;
    }};
}
