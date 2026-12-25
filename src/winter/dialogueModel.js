// Dialogue is plain user-authored text. The viewer must render it using
// textContent, never as HTML. A height change belongs to its round so
// reordering or removing that round cannot detach the action from its lines.

export const DIALOGUE_ROUND_LIMIT=16;
export const DIALOGUE_LINE_LIMIT=240;

export const DEFAULT_DIALOGUES=Object.freeze({
  enabled:false,
  showPendantHint:false,
  rounds:Object.freeze([
    Object.freeze({
      id:'dialogue-1',
      doria:'我昨晚梦见自己变成朵莉布了。',
      lubu:'难怪我一觉醒来，红色双马尾没了。',
      lowerLiBu:false,
    }),
    Object.freeze({
      id:'dialogue-2',
      doria:'可我还想再长高一点。',
      lubu:'那你等我一下。',
      lowerLiBu:true,
    }),
    Object.freeze({
      id:'dialogue-3',
      doria:'……你往下挪，哪算我长高啦？',
      lubu:'可我现在看你，得抬头了呀。',
      lowerLiBu:false,
    }),
  ]),
});

const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const fail=message=>{throw new Error(message)};

const clone=value=>({
  enabled:value.enabled,
  showPendantHint:value.showPendantHint,
  rounds:value.rounds.map(round=>({...round})),
});

function line(value,label){
  if(typeof value!=='string')fail(label+'需要使用文字。');
  const clean=value.trim();
  if(Array.from(clean).length>DIALOGUE_LINE_LIMIT)fail(label+'最多可填写 '+DIALOGUE_LINE_LIMIT+' 个字。');
  if(/[\u0000-\u0008\u000b-\u001f\u007f]/.test(clean)){
    fail(label+'不能包含控制字符。');
  }
  return clean;
}

export function defaultDialogues(){
  return clone(DEFAULT_DIALOGUES);
}

export function normalizeDialogues(value){
  if(value===undefined)return defaultDialogues();
  if(!object(value))fail('人偶对话设置格式不正确。');
  const enabled=value.enabled??DEFAULT_DIALOGUES.enabled;
  const showPendantHint=value.showPendantHint??DEFAULT_DIALOGUES.showPendantHint;
  if(typeof enabled!=='boolean'||typeof showPendantHint!=='boolean'){
    fail('人偶对话开关设置不正确。');
  }
  const input=value.rounds??DEFAULT_DIALOGUES.rounds;
  if(!Array.isArray(input)||input.length<1||input.length>DIALOGUE_ROUND_LIMIT){
    fail('对白轮数需要在 1 至 '+DIALOGUE_ROUND_LIMIT+' 轮之间。');
  }
  const ids=new Set();
  const rounds=input.map((round,index)=>{
    const label='第 '+(index+1)+' 轮对白';
    if(!object(round))fail(label+'格式不正确。');
    const id=round.id;
    if(typeof id!=='string'||!/^[a-z0-9][a-z0-9-]{0,63}$/i.test(id)||ids.has(id)){
      fail(label+'的编号无效或重复。');
    }
    ids.add(id);
    const lowerLiBu=round.lowerLiBu??false;
    if(typeof lowerLiBu!=='boolean')fail(label+'的动作开关设置不正确。');
    return {
      id,
      doria:line(round.doria,label+'朵莉亚台词'),
      lubu:line(round.lubu,label+'吕布台词'),
      lowerLiBu,
    };
  });
  return {enabled,showPendantHint,rounds};
}

function nextId(rounds){
  let i=rounds.length+1;
  while(rounds.some(round=>round.id==='dialogue-'+i))i++;
  return 'dialogue-'+i;
}

export function addDialogue(value,{
  id,afterId,doria='',lubu='',lowerLiBu=false,
}={}){
  const current=normalizeDialogues(value);
  if(current.rounds.length>=DIALOGUE_ROUND_LIMIT)fail('对白最多支持 '+DIALOGUE_ROUND_LIMIT+' 轮。');
  const key=id??nextId(current.rounds);
  if(typeof key!=='string'||!/^[a-z0-9][a-z0-9-]{0,63}$/i.test(key)||
    current.rounds.some(round=>round.id===key))fail('新增对白的编号无效或重复。');
  if(typeof lowerLiBu!=='boolean')fail('下降动作设置不正确。');
  const round={id:key,doria:line(doria,'朵莉亚台词'),lubu:line(lubu,'吕布台词'),lowerLiBu};
  const rounds=[...current.rounds];
  if(afterId===undefined)rounds.push(round);
  else{
    const index=rounds.findIndex(item=>item.id===afterId);
    if(index<0)fail('找不到要插入位置的对白轮次。');
    rounds.splice(index+1,0,round);
  }
  return {...current,rounds};
}

export function updateDialogue(value,id,patch={}){
  const current=normalizeDialogues(value);
  if(!object(patch))fail('对白修改格式不正确。');
  const index=current.rounds.findIndex(round=>round.id===id);
  if(index<0)fail('找不到要修改的对白轮次。');
  const round=current.rounds[index];
  const next={...round};
  for(const key of ['doria','lubu']){
    if(patch[key]!==undefined)next[key]=line(patch[key],key==='doria'?'朵莉亚台词':'吕布台词');
  }
  if(patch.lowerLiBu!==undefined){
    if(typeof patch.lowerLiBu!=='boolean')fail('下降动作设置不正确。');
    next.lowerLiBu=patch.lowerLiBu;
  }
  return {...current,rounds:current.rounds.map((item,i)=>i===index?next:item)};
}

export function reorderDialogue(value,id,direction){
  const current=normalizeDialogues(value);
  if(direction!=='up'&&direction!=='down'&&direction!==-1&&direction!==1){
    fail('对白排序方向不正确。');
  }
  const index=current.rounds.findIndex(round=>round.id===id);
  if(index<0)fail('找不到要排序的对白轮次。');
  const offset=direction==='up'||direction===-1?-1:1;
  const destination=index+offset;
  if(destination<0||destination>=current.rounds.length)return current;
  const rounds=[...current.rounds];
  [rounds[index],rounds[destination]]=[rounds[destination],rounds[index]];
  return {...current,rounds};
}

export function deleteDialogue(value,id){
  const current=normalizeDialogues(value);
  if(!current.rounds.some(round=>round.id===id))fail('找不到要删除的对白轮次。');
  if(current.rounds.length<=1)fail('至少需要保留一轮对白。');
  // The movement flag is part of the deleted round, so no separate action
  // reference remains to clean up or accidentally follow another round.
  return {...current,rounds:current.rounds.filter(round=>round.id!==id)};
}
