import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cues, score } from '../src/winter/score.js';

const root=new URL('../',import.meta.url);
const html=readFileSync(new URL('index.html',root),'utf8');
const ending=html.match(/<section\b[^>]*\bid="ending"[^>]*>([\s\S]*?)<\/section>/)?.[0];

test('徽章与可编辑英文祝福位于同一结尾区域，初始不在开场显示',()=>{
  assert.ok(ending);
  assert.match(ending,/^<section\b[^>]*\bhidden\b/);
  const heading=ending.match(/<div\b[^>]*\bid="ending-heading"[^>]*>([\s\S]*?)<\/div>/)?.[1];
  assert.ok(heading);
  assert.match(heading,/<img\b[^>]*\balt="[^"]+"/);
  assert.match(heading,/<h2\b[^>]*\blang="en"/);
  assert.ok(heading.indexOf('<img')<heading.indexOf('<h2'));
  assert.equal((html.match(/running-club-badge\.webp/g)||[]).length,1);
});

test('徽章沿用结尾淡入时间，高潮前和重播时隐藏，最终持续显示',()=>{
  const beginning=score(-1,12),before=score(cues.crown+.6,12);
  const middle=score(cues.crown+1.8,12),end=score(cues.end,12);
  assert.equal(beginning.text,0);
  assert.equal(before.text,0);
  assert.ok(middle.text>0 && middle.text<1);
  assert.equal(end.text,1);
  assert.equal(score(cues.end+20,12).text,1);
  assert.equal(score(0,12).text,0);
});

test('徽章使用项目内的WebP素材，既能本地加载也随winter资源目录构建',()=>{
  const src=ending.match(/<img\b[^>]*\bsrc="([^"]+)"/)?.[1];
  assert.equal(src,'./winter/running-club-badge.webp');
  const image=readFileSync(new URL('public/'+src.slice(2),root));
  assert.equal(image.subarray(0,4).toString(),'RIFF');
  assert.equal(image.subarray(8,12).toString(),'WEBP');
  assert.ok(image.length>1000);
  const config=readFileSync(new URL('vite.config.js',root),'utf8');
  assert.match(config,/const files\s*=\s*\[[\s\S]*?['"]winter['"]/);
});
