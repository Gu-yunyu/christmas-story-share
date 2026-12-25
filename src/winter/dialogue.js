import { defaultDialogues, normalizeDialogues } from './dialogueModel.js';
import './dialogue.css';

export function createDialogue({host,onPose=()=>{},getConfig=()=>defaultDialogues()}){
  const layer=document.createElement('div');
  layer.className='dialogue-layer';
  layer.hidden=true;
  layer.innerHTML='<button class="dialogue-hotspot dialogue-doria" aria-label="点击朵莉亚"></button>'+
    '<button class="dialogue-hotspot dialogue-lubu" aria-label="点击吕布"></button>'+
    '<div class="dialogue-bubble dialogue-bubble-doria" hidden></div>'+
    '<div class="dialogue-bubble dialogue-bubble-lubu" hidden></div>';
  host.append(layer);
  const doria=layer.querySelector('.dialogue-doria');
  const lubu=layer.querySelector('.dialogue-lubu');
  const bubbles=[layer.querySelector('.dialogue-bubble-doria'),layer.querySelector('.dialogue-bubble-lubu')];
  let unlocked=new Set(),rounds=[],enabled=true,roundIndex=0,lineIndex=0,timer,full=false,active=false;
  const hide=()=>bubbles.forEach(node=>{node.hidden=true;node.textContent=''});
  function reset(){
    clearInterval(timer);timer=null;unlocked=new Set();roundIndex=0;lineIndex=0;full=false;active=false;hide();layer.hidden=true;onPose({lower:0,wobble:0,ring:0});
  }
  function configure(value){const next=normalizeDialogues(value??getConfig());rounds=next.rounds;enabled=next.enabled;layer.dataset.hint=next.showPendantHint?'1':'0';if(!enabled)reset()}
  function setUnlocked(id){if(!enabled)return;if(id==='doria'||id==='lubu')unlocked.add(id);layer.hidden=!(unlocked.size===2);if(unlocked.size<2)hide()}
  function next(){
    if(!active){active=true;roundIndex=0;lineIndex=0;full=false}
    const round=rounds[roundIndex];if(!round)return finish();
    const text=lineIndex===0?round.doria:round.lubu;
    const bubble=bubbles[lineIndex];bubble.hidden=false;
    if(full){full=false;lineIndex++;if(lineIndex>1){if(round.lowerLiBu)onPose({lower:1,wobble:.03,ring:.7});roundIndex++;lineIndex=0;if(roundIndex>=rounds.length)return finish();}return next()}
    full=true;let i=0;clearInterval(timer);bubble.textContent='';
    timer=setInterval(()=>{bubble.textContent=text.slice(0,++i);if(i>=text.length)clearInterval(timer)},80);
  }
  function finish(){clearInterval(timer);timer=null;active=false;setTimeout(()=>onPose({lower:0,wobble:0,ring:.7}),2000)}
  doria.onclick=next;lubu.onclick=next;
  layer.addEventListener('click',event=>{if(event.target.classList.contains('dialogue-bubble'))next()});
  configure();
  return {configure,setUnlocked,reset,show:()=>{if(unlocked.size===2)layer.hidden=false},get unlocked(){return new Set(unlocked)}};
}
