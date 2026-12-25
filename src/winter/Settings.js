import './settings.css';
import { cues } from './score.js';
import { normalizeSettings, selectPhotos, albumPlan, exportSettings, importSettings,
  COPY_LIMITS, PHOTO_CAPTION_LIMIT, VOICE_EFFECTS, VOICE_EFFECT_LABELS,
  VOICE_CUSTOM_LIMIT } from './settingsModel.js';
import { readLocalPhoto, renderCrop, imageDimensions } from './imageEditing.js';
import { addDialogue, deleteDialogue, reorderDialogue, updateDialogue } from './dialogueModel.js';
import { createFixedShareSnapshot } from './fixedShare.js';
import { renderInvitationPoster, saveInvitationPoster, safeShareUrl } from './sharePoster.js';
import posterCoverUrl from '../../docs/winter/tree.jpg?url';

const clone = value => JSON.parse(JSON.stringify(value));
const accept = 'image/jpeg,image/png,image/webp';
const clock = value => {
  const seconds = Math.max(0, Math.floor(Number(value) || 0));
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
};
const make = (name, className = '', text = '') => {
  const node = document.createElement(name);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
};
const button = (text, className = '') => {
  const node = make('button', className, text);
  node.type = 'button';
  return node;
};
const posterCover = new Image();
posterCover.src = posterCoverUrl;

export function createSettings({
  host, trigger, getConfig, defaults, onApply, onSeek, onImmersive,
  getPlayback = () => ({ time: 0, duration: cues.end, running: false }),
  onOpen = () => {}, onClose = () => {}, notify = () => {},
  getVoiceStatus = () => ({state:'missing'}), onPrepareVoice = async () => {},
  features = { voice: true, dialogues: true, share: false },
}) {
  const shell = make('div', 'gift-settings-shell');
  shell.hidden = true;
  const scrim = button('关闭设置', 'gift-settings-scrim');
  scrim.tabIndex = -1;
  scrim.setAttribute('aria-hidden', 'true');
  const dialog = make('dialog', 'gift-settings');
  dialog.id = 'gift-settings';
  dialog.setAttribute('aria-labelledby', 'gift-settings-title');
  dialog.setAttribute('aria-describedby', 'gift-settings-intro');
  dialog.setAttribute('aria-modal', 'true');
  dialog.tabIndex = -1;
  shell.append(scrim, dialog);
  host.append(shell);
  trigger.setAttribute('aria-controls', dialog.id);
  trigger.setAttribute('aria-haspopup', 'dialog');

  let draft, dirty = false, busy = false, open = false, dragged = null, cropId = null, cropToken = 0;
  let previousFocus, inertStates = [], importInput, photoInput, portraitInput;
  let photoList, stats, cropBox, status, saveButton, seek, seekTime, copyFields, tones;
  let voiceEnabled,voiceSeconds,voiceCueList,voiceName,voiceSecret,voiceLetter,voiceModelStatus,voicePrepare;
  let gesturesEnabled;
  let voiceStatusTimer,offlineStatus;
  let dialogueEnabled,dialogueHint,dialogueList;
  let shareIdInput,shareUrlInput,sharePreview,shareStatus,lastPoster,lastPosterUrl='';
  const toast = (message, error = false) => {
    status.textContent = message;
    status.classList.toggle('is-error', error);
    if (error) status.scrollIntoView({ block: 'nearest' });
  };
  const change = () => {
    dirty = true;
    saveButton.textContent = '保存并应用';
    status.textContent = '修改尚未应用，保存后会更新当前故事。';
    status.classList.remove('is-error');
  };
  const task = async callback => {
    if (busy) return;
    busy = true;
    dialog.setAttribute('aria-busy', 'true');
    saveButton.disabled = true;
    try { await callback(); }
    catch (error) { toast(error.message || '操作未完成，请重试。', true); }
    finally {
      busy = false;
      dialog.removeAttribute('aria-busy');
      saveButton.disabled = false;
      refresh();
    }
  };

  function group(title, description = '') {
    const section = make('div', 'gift-settings-group');
    const heading = make('h3', '', title);
    section.append(heading);
    if (description) section.append(make('p', 'gift-settings-help', description));
    body.append(section);
    return section;
  }
  function hiddenFile(multiple, types) {
    const input = make('input');
    input.type = 'file'; input.multiple = multiple; input.accept = types; input.hidden = true;
    dialog.append(input);
    return input;
  }
  function field(parent, label, name, multiline = false, limit = 100) {
    const wrapper = make('label', 'gift-settings-field');
    wrapper.append(make('span', '', label));
    const input = make(multiline ? 'textarea' : 'input');
    input.name = name;
    if (!multiline) input.type = 'text';
    else input.rows = 2;
    input.maxLength = limit;
    input.addEventListener('input', () => { draft.copy[name] = input.value; change(); });
    wrapper.append(input); parent.append(wrapper);
    return input;
  }

  const header = make('header', 'gift-settings-header');
  const heading = make('div');
  heading.append(make('p', 'gift-settings-eyebrow', '让这场雪属于你'));
  const title = make('h2', '', '故事设置');
  title.id = 'gift-settings-title';
  const closeButton = button('×', 'gift-settings-close');
  closeButton.title = '关闭设置'; closeButton.setAttribute('aria-label', '关闭设置');
  heading.append(title); header.append(heading, closeButton); dialog.append(header);
  const body = make('div', 'gift-settings-body');
  dialog.append(body);
  const intro = make('p', 'gift-settings-intro', '调整照片与文字，写下只属于你们的圣诞故事。打开设置时，故事会暂停。');
  intro.id = 'gift-settings-intro'; body.append(intro);

  const toneGroup = group('画面色调', '只调整雪夜的色彩氛围，金边红星保留原来的红色。');
  tones = make('div', 'gift-settings-tones');
  for (const [value, label, colour] of [
    ['pink', '粉金', '#ed95b1'], ['ice', '冰蓝', '#a8d7f0'],
    ['champagne', '香槟金', '#e3c18b'], ['violet', '梦幻紫', '#bba1ec'],
  ]) {
    const item = make('label', 'gift-settings-tone');
    const input = make('input'); input.type = 'radio'; input.name = 'gift-tone'; input.value = value;
    input.addEventListener('change', () => { if (!busy) { draft.tone = value; change(); } });
    const dot = make('span', 'gift-settings-tone-dot'); dot.style.setProperty('--swatch', colour);
    item.append(input, dot, make('span', '', label)); tones.append(item);
  }
  toneGroup.append(tones);

  const photoGroup = group('照片与回忆', '照片按下面的顺序播放。同一张照片可以分配到多个场景，水晶球只选一张。');
  const photoActions = make('div', 'gift-settings-actions');
  const addPhotos = button('＋ 添加照片', 'gift-settings-secondary');
  const addPortrait = button('添加水晶球合照', 'gift-settings-quiet');
  photoActions.append(addPhotos, addPortrait); photoGroup.append(photoActions);
  stats = make('p', 'gift-settings-photo-stats');
  stats.setAttribute('aria-live', 'polite'); photoGroup.append(stats);
  photoList = make('ol', 'gift-settings-photos');
  photoList.setAttribute('aria-label', '按剧情顺序排列的照片'); photoGroup.append(photoList);
  cropBox = make('div', 'gift-settings-crop'); cropBox.hidden = true; photoGroup.append(cropBox);
  photoGroup.append(make('p', 'gift-settings-help', '相册最多24张，树上照片最多6张。多出的照片保留在照片库，勾选用途后参与故事。没有上传照片时沿用默认插画。配文建议每张80字以内，长配文会自动缩小，照片较多时可能来不及读完。'));

  const textGroup = group('写给对方的话', '独立配文在对应照片出现时浮现。这里的文字用于开场、结尾和星座彩蛋。');
  copyFields = {
    openingTitle: field(textGroup, '开场英文标题', 'openingTitle', false, COPY_LIMITS.openingTitle),
    openingSubtitle: field(textGroup, '开场中文文字', 'openingSubtitle', true, COPY_LIMITS.openingSubtitle),
    english: field(textGroup, '结尾英文祝福', 'english', false, COPY_LIMITS.english),
    invitation: field(textGroup, '海报邀请文案', 'invitation', true, COPY_LIMITS.invitation),
    wish: field(textGroup, '结尾中文告白', 'wish', true, COPY_LIMITS.wish),
    signature: field(textGroup, '署名', 'signature', false, COPY_LIMITS.signature),
    secret: field(textGroup, '星座隐藏祝福', 'secret', true, COPY_LIMITS.secret),
  };

  const shareGroup=group('寄出这场雪','生成粉金雪夜邀请海报和本地固定快照。快照会固定生成时的文字与照片，之后修改内容需要另存一个新版本。');
  shareGroup.hidden=!features.share;
  shareIdInput=field(shareGroup,'快照编号','share-version',false,8);
  shareIdInput.value='R001';
  shareIdInput.pattern='R[0-9]{3,}';
  shareIdInput.title='使用 R001、R002 这样的编号';
  shareUrlInput=field(shareGroup,'公开 HTTPS 分享地址（可选）','share-url',false,500);
  shareUrlInput.placeholder='发布后填写，例如 https://example.com/r001/';
  const shareActions=make('div','gift-settings-actions');
  const previewShare=button('预览海报','gift-settings-secondary');
  const savePoster=button('保存海报 PNG','gift-settings-secondary');
  const snapshotButton=button('生成固定快照 JSON','gift-settings-secondary');
  shareActions.append(previewShare,savePoster,snapshotButton);shareGroup.append(shareActions);
  sharePreview=make('img','gift-settings-share-preview');
  sharePreview.alt='粉金雪夜邀请海报预览';sharePreview.hidden=true;shareGroup.append(sharePreview);
  shareStatus=make('p','gift-settings-help');shareStatus.setAttribute('role','status');shareStatus.setAttribute('aria-live','polite');
  shareGroup.append(shareStatus,make('p','gift-settings-help','当前没有正式 HTTPS 发布地址时，海报不含二维码。固定快照 JSON 可交给本地发布脚本生成独立静态版本，未经确认不会上传。'));
  function releaseId(){
    const id=shareIdInput.value.trim().toUpperCase();
    if(!/^R\d{3,}$/.test(id))throw new Error('快照编号请填写 R001 这样的格式。');
    return id;
  }
  function downloadBlob(blob,name){
    const url=URL.createObjectURL(blob);const link=make('a');link.href=url;link.download=name;
    dialog.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  async function buildPoster(){
    const id=releaseId();
    if(!posterCover.complete){try{await posterCover.decode()}catch{}}
    const result=await renderInvitationPoster({
      title:draft.copy.openingTitle,greeting:draft.copy.english,
      invitation:draft.copy.invitation,signer:draft.copy.signature,
      shareUrl:safeShareUrl(shareUrlInput.value),coverImage:posterCover.naturalWidth?posterCover:undefined,
    });
    lastPoster=result;
    if(lastPosterUrl)URL.revokeObjectURL(lastPosterUrl);
    lastPosterUrl=URL.createObjectURL(result.blob);
    sharePreview.src=lastPosterUrl;sharePreview.hidden=false;
    shareStatus.textContent=result.hasQr?'已生成含二维码的海报。':'已生成本地预览海报，尚未配置有效的公开 HTTPS 地址。';
    return {id,result};
  }
  previewShare.addEventListener('click',()=>task(async()=>{await buildPoster()}));
  savePoster.addEventListener('click',()=>task(async()=>{
    const {id,result}=await buildPoster();
    await saveInvitationPoster({canvas:result.canvas,blob:result.blob,fileName:'寄出这场雪-'+id+'.png'});
    shareStatus.textContent=result.hasQr?'海报 PNG 已保存。':'海报 PNG 已保存，二维码会在填写有效的公开 HTTPS 地址后显示。';
  }));
  snapshotButton.addEventListener('click',()=>task(async()=>{
    const id=releaseId();
    const snapshot=createFixedShareSnapshot(normalizeSettings(draft),{id});
    const json=JSON.stringify(snapshot,null,2);
    downloadBlob(new Blob([json],{type:'application/json'}),id+'-fixed-share.json');
    shareStatus.textContent=id+' 固定快照已导出。生成后照片和文字不会跟随本机草稿变化。';
  }));

  const playbackGroup = group('播放与沉浸', '进度调整会同步音乐、镜头和粒子，整段剧情时长保持不变。');
  const seekLabel = make('label', 'gift-settings-field');
  seekLabel.append(make('span', '', '播放进度'));
  const seekRow = make('div', 'gift-settings-seek');
  seek = make('input'); seek.type = 'range'; seek.min = '0'; seek.max = String(cues.end); seek.step = '.05';
  seek.setAttribute('aria-label', '播放进度');
  seekTime = make('output'); seekTime.htmlFor = 'gift-seek'; seek.id = 'gift-seek';
  seekRow.append(seek, seekTime); seekLabel.append(seekRow); playbackGroup.append(seekLabel);
  seek.addEventListener('input', () => {
    seekTime.textContent = clock(seek.value) + ' / ' + clock(seek.max);
    if (!busy) onSeek(Number(seek.value));
  });
  const immersive = button('进入沉浸模式', 'gift-settings-secondary');
  playbackGroup.append(immersive, make('p', 'gift-settings-help', '隐藏观看按钮，轻点画面或按 Esc 恢复。'));
  immersive.addEventListener('click', () => { if (!busy) { close(); onImmersive(); } });

  const configGroup = group('本地配置', '照片和文字保存在这台设备的浏览器中。导出文件包含照片，请妥善保管。分享网页链接不会自动同步本机设置。');
  const configActions = make('div', 'gift-settings-actions');
  const exportButton = button('导出配置', 'gift-settings-secondary');
  const importButton = button('导入配置', 'gift-settings-secondary');
  const resetButton = button('恢复默认', 'gift-settings-quiet');
  configActions.append(exportButton, importButton, resetButton); configGroup.append(configActions);
  configGroup.append(make('p', 'gift-settings-help', '导入和恢复默认会先载入编辑区，点击「保存并应用」后生效。未保存的编辑在关闭面板后仍保留，刷新页面会丢失。'));

  const voiceGroup=group('语音与手势彩蛋','仅在结尾长按树顶红星后请求麦克风和摄像头，两个权限分别生效。原曲播放与剧情时间线不会被改写。');
  voiceGroup.hidden=!features.voice;
  const voiceSwitch=make('label','gift-settings-voice-switch');
  voiceEnabled=make('input');voiceEnabled.type='checkbox';voiceEnabled.name='voice-enabled';
  voiceEnabled.addEventListener('change',()=>{if(busy)return;draft.voice.enabled=voiceEnabled.checked;change()});
  voiceSwitch.append(voiceEnabled,make('span','','启用中文语音暗号'));voiceGroup.append(voiceSwitch);
  const gestureSwitch=make('label','gift-settings-voice-switch');
  gesturesEnabled=make('input');gesturesEnabled.type='checkbox';gesturesEnabled.name='voice-gestures-enabled';
  gesturesEnabled.addEventListener('change',()=>{if(busy)return;draft.voice.gesturesEnabled=gesturesEnabled.checked;change()});
  gestureSwitch.append(gesturesEnabled,make('span','','启用本地手势识别'));voiceGroup.append(gestureSwitch);
  voiceGroup.append(make('p','gift-settings-help','中文声音识别最多聆听12秒。张开手掌或握拳需稳定700毫秒。麦克风和摄像头在本机处理，不上传、不录制、不保存。'));
  voiceGroup.append(make('p','gift-settings-help','请使用中文暗号。声音仅在当前设备识别，不上传、不保存。识别不可用时，也可以点选效果。'));

  const secondsLabel=make('label','gift-settings-field');
  secondsLabel.append(make('span','','聆听时长'));
  const secondsRow=make('div','gift-settings-seek');
  voiceSeconds=make('input');voiceSeconds.type='range';voiceSeconds.min='4';voiceSeconds.max='12';voiceSeconds.step='1';
  voiceSeconds.setAttribute('aria-label','语音聆听时长');
  const secondsValue=make('output');
  voiceSeconds.addEventListener('input',()=>{
    if(busy)return;draft.voice.listenSeconds=Number(voiceSeconds.value);
    secondsValue.textContent=voiceSeconds.value+' 秒';change();
  });
  secondsRow.append(voiceSeconds,secondsValue);secondsLabel.append(secondsRow);voiceGroup.append(secondsLabel);

  voiceModelStatus=make('p','gift-settings-voice-status');voiceModelStatus.setAttribute('role','status');
  voiceModelStatus.setAttribute('aria-live','polite');voiceGroup.append(voiceModelStatus);
  offlineStatus=make('p','gift-settings-voice-status');offlineStatus.setAttribute('role','status');
  voiceGroup.append(offlineStatus);
  const voiceActions=make('div','gift-settings-actions');
  voicePrepare=button('准备离线语音资源','gift-settings-secondary');
  voicePrepare.addEventListener('click',async()=>{
    voicePrepare.disabled=true;
    try{await onPrepareVoice()}finally{renderVoiceStatus()}
  });
  voiceActions.append(voicePrepare);voiceGroup.append(voiceActions);
  voiceCueList=make('div','gift-settings-voice-cues');
  voiceGroup.append(make('h4','','暗号与效果'),voiceCueList);
  function voiceTextField(label,name,multiline=false,max=64){
    const wrapper=make('label','gift-settings-field');wrapper.append(make('span','',label));
    const input=make(multiline?'textarea':'input');input.name='voice-'+name;
    if(multiline)input.rows=4;else input.type='text';input.maxLength=max;
    wrapper.append(input);voiceGroup.append(wrapper);return input;
  }
  voiceName=voiceTextField('专属名字暗号（可选）','name');
  voiceSecret=voiceTextField('私人暗号（可选）','secret');
  voiceLetter=voiceTextField('隐藏信件（需同时设置私人暗号）','letter',true,2000);
  voiceName.addEventListener('input',()=>{draft.voice.name=voiceName.value;change()});
  voiceSecret.addEventListener('input',()=>{draft.voice.secret=voiceSecret.value;change()});
  voiceLetter.addEventListener('input',()=>{draft.voice.letter=voiceLetter.value;change()});
  voiceGroup.append(make('p','gift-settings-help','填写名字并分配水晶球照片后可唤出合照。私人暗号和信件都填写后才能读信。暗号只用于互动，不能加密或保护内容。导出的配置会包含这些文字。'));
  const addCue=button('＋ 添加自定义暗号','gift-settings-secondary');
  addCue.addEventListener('click',()=>{
    if(busy)return;
    const custom=draft.voice.cues.filter(item=>!['christmas','love','snow','stars'].includes(item.id));
    if(custom.length>=VOICE_CUSTOM_LIMIT){toast('自定义暗号最多支持8条。',true);return}
    draft.voice.cues.push({id:'custom-'+(globalThis.crypto?.randomUUID?.()??Date.now().toString(36)),
      phrase:'新暗号',effect:'fireworks',enabled:true});
    change();renderVoiceCues();
  });
  voiceGroup.append(addCue);

  const dialogueGroup=group('人偶对话彩蛋','完成两个角色彩蛋后点击任意人偶开始，对白只在本机保存。');
  dialogueGroup.hidden=!features.dialogues;
  const dialogueSwitch=make('label','gift-settings-voice-switch');
  dialogueEnabled=make('input');dialogueEnabled.type='checkbox';dialogueEnabled.name='dialogue-enabled';
  dialogueEnabled.addEventListener('change',()=>{if(busy)return;draft.dialogues.enabled=dialogueEnabled.checked;change()});
  dialogueSwitch.append(dialogueEnabled,make('span','','开启双人隐藏剧情'));dialogueGroup.append(dialogueSwitch);
  const hintSwitch=make('label','gift-settings-voice-switch');
  dialogueHint=make('input');dialogueHint.type='checkbox';dialogueHint.name='dialogue-hint';
  dialogueHint.addEventListener('change',()=>{if(busy)return;draft.dialogues.showPendantHint=dialogueHint.checked;change()});
  hintSwitch.append(dialogueHint,make('span','','显示挂环闪烁提示'));dialogueGroup.append(hintSwitch);
  dialogueList=make('div','gift-settings-dialogues');dialogueGroup.append(dialogueList);
  const addRound=button('＋ 添加一轮','gift-settings-secondary');
  addRound.addEventListener('click',()=>{if(busy)return;draft.dialogues=addDialogue(draft.dialogues);change();renderDialogues()});
  dialogueGroup.append(addRound);
  function renderDialogues(){
    dialogueList.replaceChildren();
    draft.dialogues.rounds.forEach((round,index)=>{
      const row=make('div','gift-settings-dialogue');
      const title=make('div','gift-settings-dialogue-title','第 '+(index+1)+' 轮');
      const up=button('↑','gift-settings-quiet');up.disabled=index===0;up.onclick=()=>{draft.dialogues=reorderDialogue(draft.dialogues,round.id,'up');change();renderDialogues()};
      const down=button('↓','gift-settings-quiet');down.disabled=index===draft.dialogues.rounds.length-1;down.onclick=()=>{draft.dialogues=reorderDialogue(draft.dialogues,round.id,'down');change();renderDialogues()};
      const remove=button('删除本轮','gift-settings-quiet');remove.disabled=draft.dialogues.rounds.length<=1;remove.onclick=()=>{draft.dialogues=deleteDialogue(draft.dialogues,round.id);change();renderDialogues()};
      title.append(up,down,remove);row.append(title);
      for(const [key,label] of [['doria','朵莉亚'],['lubu','吕布']]){
        const field=make('label','gift-settings-field');field.append(make('span','',label));
        const input=make('textarea');input.rows=2;input.value=round[key];input.maxLength=240;
        input.addEventListener('input',()=>{draft.dialogues=updateDialogue(draft.dialogues,round.id,{[key]:input.value});change()});
        field.append(input);row.append(field);
      }
      const lower=make('label','gift-settings-voice-switch');const checkbox=make('input');checkbox.type='checkbox';checkbox.checked=round.lowerLiBu;
      checkbox.addEventListener('change',()=>{draft.dialogues=updateDialogue(draft.dialogues,round.id,{lowerLiBu:checkbox.checked});change()});
      lower.append(checkbox,make('span','','本轮结束后吕布下降'));row.append(lower);dialogueList.append(row);
    });
  }

  function renderVoiceStatus(){
    const voiceStatus=getVoiceStatus()??{state:'missing'};
    const state=voiceStatus.state;
    const offline=voiceStatus.offline??{state:'missing'};
    const messages={ready:'中文语音模型已载入。',loading:'正在载入中文语音模型…',
      missing:'中文语音模型尚未载入。',error:'中文语音模型载入失败，可重试或点选。'};
    voiceModelStatus.textContent=voiceStatus.detail||messages[state]||messages.missing;
    voiceModelStatus.classList.toggle('is-error',state==='error');
    offlineStatus.textContent=offline.detail||'首次联网后将自动缓存完整故事和语音资源。';
    offlineStatus.classList.toggle('is-error',offline.state==='error');
    const loading=state==='loading'||offline.state==='loading';
    voicePrepare.disabled=busy||loading;
    voicePrepare.textContent=loading?'正在准备…':offline.state==='ready'?'重新检查离线资源':'准备离线资源';
  }

  function renderVoiceCues(){
    voiceCueList.replaceChildren();
    for(const cue of draft.voice.cues){
      const row=make('div','gift-settings-voice-cue');
      const phraseLabel=make('label','gift-settings-field');phraseLabel.append(make('span','','语音暗号'));
      const input=make('input');input.type='text';input.maxLength=32;input.value=cue.phrase;
      input.setAttribute('aria-label','语音暗号');
      input.addEventListener('input',()=>{if(busy)return;cue.phrase=input.value;change()});
      phraseLabel.append(input);row.append(phraseLabel);
      const effectLabel=make('label','gift-settings-field');effectLabel.append(make('span','','触发效果'));
      const effect=make('select');effect.setAttribute('aria-label','暗号触发效果');
      for(const key of VOICE_EFFECTS){const option=make('option','',VOICE_EFFECT_LABELS[key]);option.value=key;effect.append(option)}
      effect.value=cue.effect;
      effect.addEventListener('change',()=>{if(busy)return;cue.effect=effect.value;change()});
      effectLabel.append(effect);row.append(effectLabel);
      const enabledLabel=make('label','gift-settings-voice-switch');
      const enabled=make('input');enabled.type='checkbox';enabled.checked=cue.enabled;
      enabled.setAttribute('aria-label','启用'+cue.phrase);
      enabled.addEventListener('change',()=>{if(busy)return;cue.enabled=enabled.checked;change()});
      enabledLabel.append(enabled,make('span','','启用'));row.append(enabledLabel);
      if(!['christmas','love','snow','stars'].includes(cue.id)){
        const remove=button('删除','gift-settings-quiet');remove.setAttribute('aria-label','删除自定义暗号 '+cue.phrase);
        remove.addEventListener('click',()=>{if(busy)return;draft.voice.cues=draft.voice.cues.filter(item=>item.id!==cue.id);change();renderVoiceCues()});
        row.append(remove);
      }
      voiceCueList.append(row);
    }
  }

  const footer = make('footer', 'gift-settings-footer');
  status = make('p', 'gift-settings-status'); status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  saveButton = button('保存并应用', 'gift-settings-save');
  footer.append(status, saveButton); dialog.append(footer);
  photoInput = hiddenFile(true, accept); portraitInput = hiddenFile(false, accept);
  importInput = hiddenFile(false, 'application/json,.json');

  function counts() {
    const selected = selectPhotos(draft);
    const count = selected.album.length;
    const description = {
      empty: '未选择相册照片', intimate: '特写与缓慢推镜', large: '大幅回忆',
      classic: '逐张显影与拼贴', quick: '紧凑显影与拼贴', paired: '部分双张并行展示',
    };
    const mode = albumPlan(draft.photos.length ? count : 12).mode;
    const sample = draft.photos.length ? '' : ' · 正在使用默认插画';
    stats.textContent = `照片库 ${draft.photos.length} 张 · 相册 ${count}/24 · 树上 ${selected.tree.length}/6 · 水晶球 ${selected.portrait ? '已选择' : '未选择'}${sample}`;
    stats.append(make('span', 'gift-settings-album-mode', description[mode] || '自动安排展示'));
  }

  function movePhoto(id, offset) {
    if (busy) return;
    const from = draft.photos.findIndex(p => p.id === id), to = from + offset;
    if (from < 0 || to < 0 || to >= draft.photos.length) return;
    const [photo] = draft.photos.splice(from, 1); draft.photos.splice(to, 0, photo);
    change(); renderPhotos();
    photoList.querySelector(`[data-photo-id="${CSS.escape(id)}"] .gift-photo-title`)?.focus();
  }

  function setUse(photo, use, value, input) {
    if (busy) { input.checked = !!photo.uses[use]; return; }
    if (value && use !== 'portrait') {
      const max = use === 'album' ? 24 : 6;
      if (draft.photos.filter(p => p.uses[use]).length >= max) {
        input.checked = false;
        toast(`已选满${max}张${use === 'album' ? '相册' : '树上'}照片，请先取消一张。`, true);
        return;
      }
    }
    if (use === 'portrait' && value) for (const p of draft.photos) p.uses.portrait = false;
    photo.uses[use] = value;
    change(); renderPhotos();
  }

  function renderPhotos() {
    photoList.replaceChildren(); counts();
    if (!draft.photos.length) {
      const empty = make('li', 'gift-settings-empty');
      empty.append(make('span', '', '把想留下的瞬间，放进这场雪。'), make('p', '', '添加照片后，可为它选择用途、调整画面并写一段话。'));
      photoList.append(empty); return;
    }
    draft.photos.forEach((photo, index) => {
      const item = make('li', 'gift-photo'); item.dataset.photoId = photo.id;
      item.draggable = true;
      item.addEventListener('dragstart', event => {
        if (busy || event.target.closest('input,textarea,button,label')) { event.preventDefault(); return; }
        dragged = photo.id; event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', photo.id); item.classList.add('is-dragging');
      });
      item.addEventListener('dragend', () => { dragged = null; item.classList.remove('is-dragging'); photoList.querySelectorAll('.is-drop-target').forEach(e => e.classList.remove('is-drop-target')); });
      item.addEventListener('dragover', event => {
        if (!dragged || dragged === photo.id || busy) return;
        event.preventDefault(); event.dataTransfer.dropEffect = 'move'; item.classList.add('is-drop-target');
      });
      item.addEventListener('dragleave', () => item.classList.remove('is-drop-target'));
      item.addEventListener('drop', event => {
        event.preventDefault();
        if (busy || !dragged || dragged === photo.id) return;
        const from = draft.photos.findIndex(p => p.id === dragged), to = draft.photos.findIndex(p => p.id === photo.id);
        if (from < 0 || to < 0) return;
        const [moved] = draft.photos.splice(from, 1); draft.photos.splice(to, 0, moved); dragged = null;
        change(); renderPhotos();
      });
      const thumb = make('img', 'gift-photo-image'); thumb.src = photo.src; thumb.alt = photo.name || '回忆照片'; thumb.loading = 'lazy'; thumb.draggable = false;
      const content = make('div', 'gift-photo-content');
      const titleRow = make('div', 'gift-photo-title-row');
      const title = make('span', 'gift-photo-title', `${index + 1}. ${photo.name || '未命名照片'}`); title.tabIndex = -1;
      const actions = make('div', 'gift-photo-order');
      for (const [label, delta, glyph] of [['上移', -1, '↑'], ['下移', 1, '↓']]) {
        const action = button(glyph); action.title = label; action.setAttribute('aria-label', label + '照片' + (index + 1));
        action.disabled = delta < 0 ? index === 0 : index === draft.photos.length - 1;
        action.addEventListener('click', () => movePhoto(photo.id, delta)); actions.append(action);
      }
      titleRow.append(title, actions); content.append(titleRow);
      const roles = make('div', 'gift-photo-uses');
      for (const [value, label] of [['portrait', '水晶球'], ['tree', '树上挂件'], ['album', '回忆相册']]) {
        const wrapper = make('label'); const input = make('input'); input.type = 'checkbox'; input.checked = !!photo.uses[value];
        input.setAttribute('aria-label', `照片${index + 1}用于${label}`);
        input.addEventListener('change', () => setUse(photo, value, input.checked, input)); wrapper.append(input, make('span', '', label)); roles.append(wrapper);
      }
      content.append(roles);
      const caption = make('textarea', 'gift-photo-caption'); caption.rows = 2; caption.maxLength = PHOTO_CAPTION_LIMIT;
      caption.value = photo.caption || ''; caption.placeholder = '为这张照片写一句话（可选）'; caption.setAttribute('aria-label', `照片${index + 1}的独立配文`);
      caption.addEventListener('input', () => { photo.caption = caption.value; change(); }); content.append(caption);
      const buttons = make('div', 'gift-photo-tools');
      const crop = button('裁剪'); crop.addEventListener('click', () => { if (!busy) editCrop(photo.id); });
      const replace = button('替换'); replace.addEventListener('click', () => {
        if (busy) return;
        const picker = hiddenFile(false, accept);
        picker.addEventListener('change', () => task(async () => {
          const file = picker.files[0]; if (!file) return;
          const picture = await readLocalPhoto(file);
          photo.src = picture.src; photo.original = picture.original; photo.name = file.name;
          photo.crop = { x: .5, y: .5, zoom: 1, aspect: picture.width / picture.height };
          if (cropId === photo.id) { cropId = null; cropBox.hidden = true; }
          change(); renderPhotos(); picker.remove();
        }), { once: true });
        picker.click();
      });
      const remove = button('删除', 'gift-photo-delete'); remove.addEventListener('click', () => {
        if (busy) return;
        draft.photos = draft.photos.filter(p => p.id !== photo.id);
        if (cropId === photo.id) { cropId = null; cropBox.hidden = true; }
        change(); renderPhotos(); toast('已从编辑区删除，保存后更新故事。');
      });
      buttons.append(crop, replace, remove); content.append(buttons);
      item.append(thumb, content); photoList.append(item);
    });
  }

  async function addFiles(files, portraitOnly = false) {
    if (!files.length) return;
    const failures = []; let added = 0, unassigned = 0;
    for (const file of files) {
      toast(`正在处理照片 ${added + failures.length + 1}/${files.length}…`);
      try {
        const image = await readLocalPhoto(file);
        const uses = { portrait: portraitOnly, tree: false, album: !portraitOnly && draft.photos.filter(p => p.uses.album).length < 24 };
        if (portraitOnly) draft.photos.forEach(p => p.uses.portrait = false);
        if (!uses.album && !portraitOnly) unassigned++;
        draft.photos.push({
          id: globalThis.crypto?.randomUUID?.() || 'photo-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2),
          name: file.name, src: image.src, original: image.original, caption: '',
          crop: { x: .5, y: .5, zoom: 1, aspect: image.width / image.height }, uses,
        });
        added++;
      } catch (error) { failures.push(file.name + '，' + error.message); }
    }
    if (added) change();
    renderPhotos();
    const result = `已添加${added}张照片。` + (unassigned ? `${unassigned}张保留在照片库，尚未分配相册用途。` : '') + (failures.length ? ` ${failures.join(' ')}` : '保存后会更新故事。');
    toast(result, failures.length > 0);
  }

  function editCrop(id) {
    const photo = draft.photos.find(p => p.id === id); if (!photo) return;
    cropId = id; cropBox.hidden = false; cropBox.replaceChildren();
    const local = { x: .5, y: .5, zoom: 1, aspect: 4 / 3, ...photo.crop };
    const title = make('h4', '', '调整照片画面'); cropBox.append(title);
    const preview = make('img', 'gift-crop-preview'); preview.alt = '裁剪预览'; preview.src = photo.src; cropBox.append(preview);
    const aspectLabel = make('label', 'gift-settings-field'); aspectLabel.append(make('span', '', '画面比例'));
    const select = make('select');
    const values = [['原比例', String(photo.crop?.aspect || 4 / 3)], ['横向 4∶3', String(4 / 3)], ['方形 1∶1', '1'], ['竖向 3∶4', '.75'], ['宽屏 16∶9', String(16 / 9)]];
    values.forEach(([text, value]) => { const option = make('option', '', text); option.value = value; select.append(option); });
    select.value = String(local.aspect); aspectLabel.append(select); cropBox.append(aspectLabel);
    imageDimensions(photo.original || photo.src).then(({width,height}) => {
      if (cropId !== id) return;
      const originalAspect = width / height;
      const selectedOriginal = select.selectedIndex === 0;
      select.options[0].value = String(originalAspect);
      if (selectedOriginal) {
        const active = make('option', '', '当前裁剪比例'); active.value = String(local.aspect);
        select.append(active); select.value = String(local.aspect);
      }
    }).catch(error => toast(error.message, true));
    let previewTimer;
    function updatePreview() {
      const token = ++cropToken;
      clearTimeout(previewTimer);
      previewTimer = setTimeout(async () => {
        if (token !== cropToken || cropId !== id) return;
        try { const src = await renderCrop(photo.original || photo.src, local, 720); if (token === cropToken && cropId === id) preview.src = src; }
        catch (error) { toast(error.message, true); }
      }, 65);
    }
    select.addEventListener('change', () => { local.aspect = Number(select.value); updatePreview(); });
    for (const [key, label, min, max, step] of [['x', '左右位置', 0, 1, .01], ['y', '上下位置', 0, 1, .01], ['zoom', '放大', 1, 8, .02]]) {
      const wrapper = make('label', 'gift-settings-field'); wrapper.append(make('span', '', label));
      const range = make('input'); range.type = 'range'; range.min = String(min); range.max = String(max); range.step = String(step); range.value = String(local[key]);
      range.addEventListener('input', () => { local[key] = Number(range.value); updatePreview(); }); wrapper.append(range); cropBox.append(wrapper);
    }
    const actions = make('div', 'gift-settings-actions');
    const apply = button('使用此裁剪', 'gift-settings-secondary');
    const cancel = button('取消裁剪', 'gift-settings-quiet');
    apply.addEventListener('click', () => task(async () => {
      const source = photo.original || photo.src;
      photo.src = await renderCrop(source, local); photo.original = source; photo.crop = { ...local };
      change(); renderPhotos(); cropId = null; cropBox.hidden = true;
    }));
    cancel.addEventListener('click', () => { cropId = null; ++cropToken; cropBox.hidden = true; });
    actions.append(apply, cancel); cropBox.append(actions, make('p', 'gift-settings-help', '裁剪会用于所有已勾选的场景。原始压缩照片仍保留，可再次调整。'));
    cropBox.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    select.focus(); updatePreview();
  }

  function refreshFields() {
    for (const [key, input] of Object.entries(copyFields)) input.value = draft.copy[key] || '';
    tones.querySelectorAll('input').forEach(input => { input.checked = input.value === draft.tone; });
    voiceEnabled.checked=draft.voice.enabled;gesturesEnabled.checked=draft.voice.gesturesEnabled;
    voiceSeconds.value=String(draft.voice.listenSeconds);
    secondsValue.textContent=draft.voice.listenSeconds+' 秒';
    voiceName.value=draft.voice.name;voiceSecret.value=draft.voice.secret;voiceLetter.value=draft.voice.letter;
    renderVoiceCues();renderVoiceStatus();
    dialogueEnabled.checked=draft.dialogues.enabled;dialogueHint.checked=draft.dialogues.showPendantHint;renderDialogues();
    cropId = null; cropBox.hidden = true; ++cropToken;
    renderPhotos(); refresh();
  }
  function refresh() {
    if (!open) return;
    const state = getPlayback();
    const total = Math.max(0, Number(state.duration) || cues.end);
    seek.max = String(total);
    seek.value = String(Math.min(total, Number(state.time) || 0));
    seek.disabled = busy || state.running === false;
    seekTime.textContent = clock(seek.value) + ' / ' + clock(total);
    renderVoiceStatus();
  }

  function show() {
    if (open) return;
    if (!dirty) draft = clone(getConfig());
    previousFocus = document.activeElement;
    inertStates = [...host.children].filter(element => element !== shell).map(element => [element, element.inert]);
    inertStates.forEach(([element]) => { element.inert = true; });
    open = true; shell.hidden = false; dialog.setAttribute('open', '');
    clearInterval(voiceStatusTimer);voiceStatusTimer=setInterval(renderVoiceStatus,1000);
    trigger.setAttribute('aria-expanded', 'true');
    onOpen(); refreshFields();
    toast(dirty ? '继续编辑尚未应用的修改。' : '设置仅保存在本机，不会自动上传。');
    closeButton.focus();
  }
  function close() {
    if (!open || busy) return;
    open = false; shell.hidden = true; dialog.removeAttribute('open');
    clearInterval(voiceStatusTimer);voiceStatusTimer=null;
    trigger.setAttribute('aria-expanded', 'false');
    inertStates.forEach(([element, inert]) => { element.inert = inert; }); inertStates = [];
    onClose(); previousFocus?.focus?.({preventScroll:true});
  }
  function trap(event) {
    if (!open) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); return; }
    if (event.key !== 'Tab') return;
    const focusable = [...dialog.querySelectorAll('button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled),[tabindex="0"]')].filter(e => !e.hidden && e.getClientRects().length);
    const first = focusable[0], last = focusable.at(-1);
    if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  }
  dialog.addEventListener('keydown', trap);
  trigger.addEventListener('click', show);
  scrim.addEventListener('click', close); closeButton.addEventListener('click', close);
  addPhotos.addEventListener('click', () => { if (!busy) photoInput.click(); });
  addPortrait.addEventListener('click', () => { if (!busy) portraitInput.click(); });
  photoInput.addEventListener('change', () => task(async () => { await addFiles([...photoInput.files]); photoInput.value = ''; }));
  portraitInput.addEventListener('change', () => task(async () => { await addFiles([...portraitInput.files], true); portraitInput.value = ''; }));
  importButton.addEventListener('click', () => { if (!busy) importInput.click(); });
  importInput.addEventListener('change', () => task(async () => {
    const file = importInput.files[0]; if (!file) return;
    if (file.size > 100 * 1024 * 1024) throw new Error('配置文件超过100 MB，请减少照片或缩小图片后重新导出。');
    draft = importSettings(await file.text()); dirty = true; refreshFields();
    toast('配置已载入编辑区，检查后点击「保存并应用」。'); importInput.value = '';
  }));
  exportButton.addEventListener('click', () => task(async () => {
    const source = exportSettings(normalizeSettings(draft));
    const url = URL.createObjectURL(new Blob([source], { type: 'application/json' }));
    const link = make('a'); link.href = url; link.download = '圣诞故事配置.json';
    dialog.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('已导出当前编辑内容，包含照片、暗号和信件，请妥善保管。');
  }));
  resetButton.addEventListener('click', () => {
    if (busy) return;
    draft = clone(typeof defaults === 'function' ? defaults() : defaults); dirty = true; refreshFields();
    toast('默认设置已载入编辑区，点击「保存并应用」后替换本机保存的设置。');
  });
  saveButton.addEventListener('click', () => task(async () => {
    const next = normalizeSettings(draft);
    toast('正在保存并更新故事…');
    await onApply(next);
    draft = clone(getConfig()); dirty = false; refreshFields();
    toast('已保存到本机并应用，关闭设置继续观看。');
    notify('设置已保存并应用。');
  }));

  return {
    refresh,
    isOpen: () => open,
    close,
    destroy() {
      busy = false; close(); shell.remove(); trigger.removeEventListener('click', show);
    },
  };
}
