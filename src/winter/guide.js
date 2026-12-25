import { voiceTriggers } from './settingsModel.js';
export function guideCopy(config=defaultSettingsLike()) {
  const voice=voiceTriggers(config.voice??{});
  const lines=[
    '✦ 藏在雪里的秘密','这棵圣诞树里，藏着一些小秘密。','如果你愿意，可以慢慢寻找它们。',
    '✧ 关于星星','当两个星座亮起时，试着先触碰左边，再触碰右边。',
  ];
  if(voice.length){
    lines.push('✧ 关于声音','故事结束后，长按树顶的红星两秒。','试着说出：');
    lines.push(...voice.filter(item=>['fireworks','love','snow','stars'].includes(item.effect)).map(item=>'「'+item.phrase+'」'));
    if(config.voice?.name)lines.push('也可以试着说出你的名字。');
    if(config.voice?.secret&&config.voice?.letter)lines.push('或者只有我们知道的那句话。');
  }
  if(config.voice?.gesturesEnabled!==false)lines.push('✧ 关于手势','长按树顶红星后，允许使用摄像头。','试着张开手掌 🖐','再试着握紧拳头 ✊','每个动作稍微停留一下。');
  if(config.dialogues?.enabled)lines.push('✧ 关于树上的两个小家伙','完成上面的两种手势后，轻轻碰一下他们。');
  lines.push('愿你找到所有藏在雪里的秘密。');
  return lines.join('\n');
}
function defaultSettingsLike(){return {voice:{enabled:false,gesturesEnabled:false,cues:[]},dialogues:{enabled:false}}}
