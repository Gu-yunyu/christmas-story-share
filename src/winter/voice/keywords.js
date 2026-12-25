import { pinyin } from 'pinyin-pro';

// WenetSpeech 3.3M mobile, tokens.txt (only Mandarin phones). Reject unknown
// tokens before they can invalidate the entire native keyword graph.
const phones = new Set((
  'f ù ǔ zh y ī sh ēng uè p iàn j q s ān b ā l íng iǔ ch ǐ ì èr w r án én ó g uǎn c āng ǎn x iān ōng àng òng d ài iù ìng ū m àn ǎ í z k ǒu ūn uó èng òu ú éng à iào āo ào h uáng t iáo è iǎn er n èi ǐng uā ēi ǎo iú uàng uí ǜ āi óu ià ǎng īn uà uǐ ái ò ē óng uàn é ìn ùn uò ún uì uān ǐn iāo ōu uán iǎo á ér èn ěi ián ēn iā ǚ áng iě ǒng éi iāng ín ié īng ō ěr ué iǎng uō ǎi ěn en i ǒ uǒ iè iū iàng uāng uá ě e iǎ iáng iē uī ěng uài áo a ou ǔn uái uāi ióng ei ń iá iōng üè uē uǎng uǎ o uǎi uě ǘ uo iǒng üě ang ia u'
).split(' '));

export function encodePhrase(phrase) {
  const text = phrase.replace(/[\p{P}\s]/gu, '');
  if (!/^\p{Script=Han}{2,64}$/u.test(text)) return '';
  const syllables = pinyin(text, {type:'array', toneSandhi:false});
  const parts = syllables.flatMap(s => {
    const initial = s.match(/^(zh|ch|sh|[bpmfdtnlgkhjqxrzcswy])/u)?.[0];
    return initial ? [initial, s.slice(initial.length)] : [s];
  });
  return parts.every(part => phones.has(part)) ? parts.join(' ') : '';
}

// Never put user strings (including the private phrase) into KWS syntax,
// recognition results, worker diagnostics or network requests.
export function keywordTable(triggers) {
  const rows = [], seen = new Set();
  triggers.forEach(({phrase}, index) => {
    const tokens = encodePhrase(phrase);
    if (!tokens || seen.has(tokens)) return;
    seen.add(tokens);
    rows.push(tokens+' @cue'+index);
  });
  return {keywords:rows.join('\n'), skipped:triggers.length-rows.length};
}
