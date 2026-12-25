import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDialogue, deleteDialogue, defaultDialogues, normalizeDialogues,
  reorderDialogue, updateDialogue, DIALOGUE_LINE_LIMIT, DIALOGUE_ROUND_LIMIT,
} from '../src/winter/dialogueModel.js';

test('默认对白遵循三轮剧情，下降动作绑定第二轮',()=>{
  const value=defaultDialogues();
  assert.deepEqual(value.rounds.map(({doria,lubu,lowerLiBu})=>[doria,lubu,lowerLiBu]),[
    ['我昨晚梦见自己变成朵莉布了。','难怪我一觉醒来，红色双马尾没了。',false],
    ['可我还想再长高一点。','那你等我一下。',true],
    ['……你往下挪，哪算我长高啦？','可我现在看你，得抬头了呀。',false],
  ]);
  assert.equal(value.enabled,false);
  assert.equal(value.showPendantHint,false);
});

test('旧设置缺少对白时使用默认值，普通文本往返保持纯文本',()=>{
  assert.deepEqual(normalizeDialogues(undefined),defaultDialogues());
  const value=defaultDialogues();
  value.rounds[0].doria='<script>alert(1)</script>';
  const saved=normalizeDialogues(value);
  assert.equal(saved.rounds[0].doria,'<script>alert(1)</script>');
  // Render these strings with textContent, never innerHTML.
  assert.equal(typeof saved.rounds[0].doria,'string');
  assert.equal(saved.rounds[0].doria.includes('<script>'),true);
});

test('对白长度有界且清除危险控制符',()=>{
  const value=defaultDialogues();
  value.rounds[0].doria='字'.repeat(DIALOGUE_LINE_LIMIT+1);
  assert.throws(()=>normalizeDialogues(value),/最多可填写/);
  value.rounds[0].doria='可以换行\n之后继续';
  assert.equal(normalizeDialogues(value).rounds[0].doria,'可以换行\n之后继续');
  value.rounds[0].doria='不可见\u0007字符';
  assert.throws(()=>normalizeDialogues(value),/控制字符/);
});

test('新增对白和修改均保留各自动作，动作随对白顺序移动',()=>{
  const first=defaultDialogues();
  const inserted=addDialogue(first,{id:'quiet-round',afterId:'dialogue-1',
    doria:'先等一下。',lubu:'好。',lowerLiBu:true});
  assert.deepEqual(inserted.rounds.map(r=>r.id),['dialogue-1','quiet-round','dialogue-2','dialogue-3']);
  const modified=updateDialogue(inserted,'dialogue-1',{doria:'梦见了。'});
  assert.equal(modified.rounds[0].doria,'梦见了。');
  assert.equal(modified.rounds[0].lowerLiBu,false);
  const reordered=reorderDialogue(modified,'quiet-round','down');
  assert.deepEqual(reordered.rounds.map(r=>[r.id,r.lowerLiBu]),[
    ['dialogue-1',false],['dialogue-2',true],['quiet-round',true],['dialogue-3',false],
  ]);
  assert.deepEqual(first.rounds.map(r=>r.id),['dialogue-1','dialogue-2','dialogue-3']);
});

test('删除轮次会连同动作一起删除，且至少保留一轮',()=>{
  const added=addDialogue(defaultDialogues(),{id:'extra',lowerLiBu:true});
  const removed=deleteDialogue(added,'dialogue-2');
  assert.equal(removed.rounds.some(r=>r.id==='dialogue-2'),false);
  assert.equal(removed.rounds.some(r=>r.lowerLiBu),true);
  assert.deepEqual(removed.rounds.at(-1),{id:'extra',doria:'',lubu:'',lowerLiBu:true});
  assert.throws(()=>deleteDialogue({enabled:true,rounds:[{id:'only',doria:'',lubu:''}]},'only'),/至少需要保留/);
});

test('总开关、挂环提示、编号和轮数都经过验证',()=>{
  const value=defaultDialogues();
  value.enabled=false;value.showPendantHint=false;
  assert.deepEqual(normalizeDialogues(value),value);
  assert.throws(()=>normalizeDialogues({...value,enabled:'false'}),/开关/);
  assert.throws(()=>normalizeDialogues({...value,rounds:[...value.rounds,{...value.rounds[0]}]}),/编号/);
  const tooMany={...value,rounds:Array.from({length:DIALOGUE_ROUND_LIMIT+1},(_,i)=>({
    id:'round-'+i,doria:'',lubu:'',lowerLiBu:false,
  }))};
  assert.throws(()=>normalizeDialogues(tooMany),/对白轮数/);
  const full=addDialogue(value);
  while(full.rounds.length<DIALOGUE_ROUND_LIMIT)full.rounds.push({
    id:'round-'+full.rounds.length,doria:'',lubu:'',lowerLiBu:false,
  });
  assert.throws(()=>addDialogue(full),/最多支持/);
});
