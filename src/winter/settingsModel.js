export const SETTINGS_VERSION=1;
export const SETTINGS_MAX_BYTES=100*1024*1024;
export const TONES=['pink','ice','champagne','violet'];
export const COPY_LIMITS={openingTitle:100,openingSubtitle:240,english:140,invitation:120,wish:600,signature:60,secret:600};
export const PHOTO_CAPTION_LIMIT=600;
import { defaultDialogues, normalizeDialogues } from './dialogueModel.js';
export const VOICE_EFFECTS=['fireworks','love','snow','stars','portrait','letter'];
export const VOICE_EFFECT_LABELS={
  fireworks:'粉金烟花',love:'双星爱心',snow:'湖畔飘雪',stars:'仰望星座',
  portrait:'水晶球合照',letter:'隐藏信件',
};
export const VOICE_CUE_LIMIT=12;
export const VOICE_CUSTOM_LIMIT=8;
export const DEFAULT_VOICE={
  enabled:false,gesturesEnabled:false,listenSeconds:8,
  cues:[
    {id:'christmas',phrase:'圣诞快乐',effect:'fireworks',enabled:true},
    {id:'love',phrase:'我爱你',effect:'love',enabled:true},
    {id:'snow',phrase:'下雪吧',effect:'snow',enabled:true},
    {id:'stars',phrase:'让我看看星星',effect:'stars',enabled:true},
  ],
  name:'',secret:'',letter:'',
};
export const DEFAULT_COPY={
  openingTitle:'To Someone Special',
  openingSubtitle:'想送你一份礼物，却不知道该用什么身份。',
  english:'Merry Christmas',
  invitation:'有一场雪，想和你看。',
  wish:'我喜欢你。愿每个冬天，都能和你一起看雪。',
  signature:'稷',
  secret:'有些话只说给你听。你是我藏在雪里的星光。',
};

const object=value=>value!==null && typeof value==='object' && !Array.isArray(value);
const fail=message=>{throw new Error(message)};

function text(value,fallback,label,max){
  if(value===undefined)return fallback;
  if(typeof value!=='string')fail(label+'需要使用文字。');
  if(Array.from(value).length>max)fail(label+'最多可填写 '+max+' 个字。');
  return value;
}

function number(value,fallback,label,min,max){
  if(value===undefined)return fallback;
  if(typeof value!=='number' || !Number.isFinite(value) || value<min || value>max){
    fail(label+'超出了支持的范围。');
  }
  return value;
}

function imageData(value,label){
  if(typeof value!=='string')fail(label+'缺少图片数据。');
  const match=/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if(!match || match[2].length%4!==0)fail(label+'只支持 JPEG、PNG 或 WebP 图片数据。');
  let head;
  try {head=atob(match[2].slice(0,32))} catch {fail(label+'的图片数据损坏。')}
  const valid=match[1]==='jpeg'?head.charCodeAt(0)===255 && head.charCodeAt(1)===216 && head.charCodeAt(2)===255
    :match[1]==='png'?head.slice(0,8)==='\x89PNG\r\n\x1a\n'
    :head.slice(0,4)==='RIFF' && head.slice(8,12)==='WEBP';
  if(!valid)fail(label+'的文件类型与图片内容不符。');
  return value;
}

export function defaultSettings(story={}){
  const copy={...DEFAULT_COPY};
  for(const key of Object.keys(copy))if(typeof story[key]==='string')copy[key]=story[key];
  return {version:SETTINGS_VERSION,tone:'pink',copy,photos:[],voice:cloneVoice(DEFAULT_VOICE),dialogues:defaultDialogues()};
}

function cloneVoice(value){
  return {enabled:value.enabled,gesturesEnabled:value.gesturesEnabled,listenSeconds:value.listenSeconds,cues:value.cues.map(cue=>({...cue})),
    name:value.name,secret:value.secret,letter:value.letter};
}

function phrase(value,fallback,label,{allowEmpty=false,max=32}={}){
  if(value===undefined)value=fallback;
  if(typeof value!=='string')fail(label+'需要使用文字。');
  const clean=value.trim();
  if(allowEmpty&&!clean)return '';
  const length=Array.from(clean).length;
  if(length<2 || length>max)fail(label+'请填写2至'+max+'个字。');
  if(/[\u0000-\u001f\u007f]/.test(clean))fail(label+'不能包含控制字符。');
  return clean;
}

export function normalizeVoice(value){
  const source=value===undefined?DEFAULT_VOICE:value;
  if(!object(source))fail('语音彩蛋设置格式不正确。');
  const enabled=source.enabled??DEFAULT_VOICE.enabled;
  if(typeof enabled!=='boolean')fail('语音彩蛋开关设置不正确。');
  const gesturesEnabled=source.gesturesEnabled??DEFAULT_VOICE.gesturesEnabled;
  if(typeof gesturesEnabled!=='boolean')fail('手势彩蛋开关设置不正确。');
  const listenSeconds=number(source.listenSeconds,DEFAULT_VOICE.listenSeconds,'聆听时长',4,12);
  if(!Number.isInteger(listenSeconds))fail('聆听时长需要设置为4至12秒的整数。');
  const input=source.cues??DEFAULT_VOICE.cues;
  if(!Array.isArray(input)||input.length<4||input.length>VOICE_CUE_LIMIT)fail('语音暗号数量需要在4至12条之间。');
  const ids=new Set(),phrases=new Set();
  const cues=input.map((item,index)=>{
    const label='第'+(index+1)+'条语音暗号';
    if(!object(item))fail(label+'格式不正确。');
    const id=item.id;
    if(typeof id!=='string'||! /^[a-z0-9][a-z0-9-]{0,63}$/i.test(id)||ids.has(id))fail(label+'的编号无效或重复。');
    ids.add(id);
    const trigger=phrase(item.phrase,'',label);
    const normalized=trigger.toLocaleLowerCase('zh-CN');
    if(phrases.has(normalized))fail('语音暗号不能重复。');
    phrases.add(normalized);
    if(!VOICE_EFFECTS.includes(item.effect))fail(label+'的效果不在支持列表中。');
    const active=item.enabled??true;
    if(typeof active!=='boolean')fail(label+'的开关设置不正确。');
    return {id,phrase:trigger,effect:item.effect,enabled:active};
  });
  const builtIn=['christmas','love','snow','stars'];
  if(builtIn.some(id=>!ids.has(id)))fail('四条默认语音暗号不能删除，可将它们关闭。');
  const custom=cues.filter(item=>!builtIn.includes(item.id));
  if(custom.length>VOICE_CUSTOM_LIMIT)fail('自定义语音暗号最多支持8条。');
  const name=phrase(source.name,'','专属名字暗号',{allowEmpty:true,max:64});
  const secret=phrase(source.secret,'','私人暗号',{allowEmpty:true,max:64});
  for(const [label,value] of [['专属名字暗号',name],['私人暗号',secret]]){
    if(value&&Array.from(value).length<2)fail(label+'至少需要2个字。');
    if(value&&/[\u0000-\u001f\u007f]/.test(value))fail(label+'不能包含控制字符。');
    if(value&&phrases.has(value.toLocaleLowerCase('zh-CN')))fail(label+'与现有语音暗号重复。');
    if(value)phrases.add(value.toLocaleLowerCase('zh-CN'));
  }
  if(name&&secret&&name.toLocaleLowerCase('zh-CN')===secret.toLocaleLowerCase('zh-CN'))fail('专属名字暗号和私人暗号不能相同。');
  const letter=text(source.letter,'','隐藏信件',2000).trim();
  return {enabled,gesturesEnabled,listenSeconds,cues,name,secret,letter};
}

export function voiceTriggers(value,{hasPortrait=true}={}){
  const voice=normalizeVoice(value);
  if(!voice.enabled)return [];
  const cues=voice.cues.filter(item=>item.enabled &&
    (item.effect!=='portrait' || (voice.name && hasPortrait)) &&
    (item.effect!=='letter' || (voice.secret && voice.letter)))
    .map(item=>({...item,source:'cue'}));
  if(voice.name&&hasPortrait)cues.push({id:'name',phrase:voice.name,effect:'portrait',enabled:true,source:'name'});
  if(voice.secret&&voice.letter)cues.push({id:'secret',phrase:voice.secret,effect:'letter',enabled:true,source:'secret'});
  return cues;
}

// Only known fields are copied. Imported object properties are never assigned
// onto a prototype or interpreted as HTML, scripts, URLs, or audio settings.
export function normalizeSettings(value,{strict=false,story={}}={}){
  if(!object(value))fail('设置文件需要包含一个配置对象。');
  if((strict || value.version!==undefined) && value.version!==SETTINGS_VERSION)fail('这个设置文件的版本暂不支持。');
  const defaults=defaultSettings(story);
  const tone=value.tone??defaults.tone;
  if(!TONES.includes(tone))fail('请选择粉金、冰蓝、香槟金或梦幻紫色调。');
  if(value.copy!==undefined && !object(value.copy))fail('祝福文字格式不正确。');
  if(strict && (!object(value.copy) || !Array.isArray(value.photos)))fail('设置文件缺少祝福文字或照片列表。');
  const copy={};
  for(const key of Object.keys(DEFAULT_COPY))copy[key]=text(value.copy?.[key],defaults.copy[key],'祝福文字',COPY_LIMITS[key]);
  if(value.photos!==undefined && !Array.isArray(value.photos))fail('照片列表格式不正确。');
  const ids=new Set();
  let dataSize=0;
  const photos=(value.photos??[]).map((photo,index)=>{
    const label='第 '+(index+1)+' 张照片';
    if(!object(photo))fail(label+'格式不正确。');
    const id=text(photo.id,'',label+'编号',160);
    if(!id || ids.has(id))fail('照片编号不能为空或重复。');
    ids.add(id);
    const src=imageData(photo.src,label);
    const original=photo.original===undefined?undefined:imageData(photo.original,label+'原图');
    dataSize+=src.length+(original?.length??0);
    if(dataSize>SETTINGS_MAX_BYTES)fail('设置文件超过了 100 MB，请减少照片或压缩后再试。');
    if(photo.uses!==undefined && !object(photo.uses))fail(label+'的用途格式不正确。');
    const uses={portrait:false,tree:false,album:true};
    for(const key of Object.keys(uses)){
      if(photo.uses?.[key]!==undefined){
        if(typeof photo.uses[key]!=='boolean')fail(label+'的用途需要开启或关闭。');
        uses[key]=photo.uses[key];
      }
    }
    if(photo.crop!==undefined && !object(photo.crop))fail(label+'的裁剪格式不正确。');
    const crop={
      x:number(photo.crop?.x,.5,label+'水平裁剪位置',0,1),
      y:number(photo.crop?.y,.5,label+'垂直裁剪位置',0,1),
      zoom:number(photo.crop?.zoom,1,label+'裁剪缩放',1,8),
      aspect:number(photo.crop?.aspect,4/3,label+'裁剪比例',Number.MIN_VALUE,Number.MAX_VALUE),
    };
    const result={id,name:text(photo.name,'照片 '+(index+1),label+'名称',300),src,
      caption:text(photo.caption,'',label+'配文',PHOTO_CAPTION_LIMIT),crop,uses};
    if(original!==undefined)result.original=original;
    return result;
  });
  const count=role=>photos.filter(p=>p.uses[role]).length;
  if(count('portrait')>1)fail('水晶球主照片只能选择一张。');
  if(count('tree')>6)fail('圣诞树挂件最多选择六张照片。');
  if(count('album')>24)fail('回忆相册最多选择24张，请取消部分照片的相册用途。');
  const voice=normalizeVoice(value.voice);
  const dialogues=normalizeDialogues(value.dialogues);
  return {version:SETTINGS_VERSION,tone,copy,photos,voice,dialogues};
}

export function selectPhotos(settings){
  const photos=settings.photos??[];
  return {
    portrait:photos.find(p=>p.uses.portrait)??null,
    tree:photos.filter(p=>p.uses.tree),
    album:photos.filter(p=>p.uses.album),
  };
}

// Each group enters on one slot. The music timeline itself stays unchanged.
export function albumPlan(count){
  if(!Number.isInteger(count) || count<0 || count>24)fail('相册参与照片数量需要在0至24张之间。');
  const mode=count===0?'empty':count<=3?'intimate':count<=6?'large':count<=12?'classic':count<=18?'quick':'paired';
  const groupSize=count>=19?2:1;
  const groups=[];
  let paired=Math.max(0,count-18);
  for(let i=0;i<count;){
    const size=paired>0?2:1;
    groups.push(Array.from({length:size},(_,n)=>i+n));
    i+=size;paired--;
  }
  return {mode,count,groupSize,groups};
}

export function exportSettings(settings){
  const json=JSON.stringify(normalizeSettings(settings),null,2);
  if(new Blob([json]).size>SETTINGS_MAX_BYTES)fail('设置文件超过了100 MB，请减少照片后再导出。');
  return json;
}

export function importSettings(json){
  if(typeof json!=='string')fail('请选择 JSON 设置文件。');
  if(new Blob([json]).size>SETTINGS_MAX_BYTES)fail('设置文件超过了100 MB，请压缩后再导入。');
  let value;
  try {value=JSON.parse(json)}catch {fail('设置文件无法读取，请选择完整的 JSON 文件。')}
  return normalizeSettings(value,{strict:true});
}
