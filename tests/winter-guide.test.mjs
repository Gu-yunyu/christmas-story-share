import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultSettings } from '../src/winter/settingsModel.js';
import { guideCopy } from '../src/winter/guide.js';

test('版本3默认关闭语音、手势和双人对白时，触发指南不显示这些入口',()=>{
  const guide=guideCopy(defaultSettings());
  assert.match(guide,/关于星星/);
  assert.doesNotMatch(guide,/关于声音|关于手势|小家伙|朵莉亚|吕布|私人暗号/);
});

test('仅启用普通语音暗号时显示触发方式，不泄露互动效果名称',()=>{
  const settings=defaultSettings();
  settings.voice.enabled=true;
  const guide=guideCopy(settings);
  assert.match(guide,/长按树顶的红星两秒/);
  assert.match(guide,/「圣诞快乐」/);
  assert.doesNotMatch(guide,/粉金烟花|双星爱心|隐藏信件/);
});
