import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';

test('本地快照生成R001/R002并拒绝覆盖旧版本',()=>{
 const root=mkdtempSync(join(tmpdir(),'winter-release-'));
 try{
  mkdirSync(join(root,'dist'),{recursive:true});writeFileSync(join(root,'dist','index.html'),'hello');
  const script=join(process.cwd(),'scripts/create-winter-snapshot.mjs');
  const env={...process.env,WINTER_DIST:join(root,'dist')};
  execFileSync(process.execPath,[script,join(root,'out'),'R001'],{cwd:root,env});
  assert.equal(readFileSync(join(root,'out/R001/index.html'),'utf8'),'hello');
  execFileSync(process.execPath,[script,join(root,'out'),'R002'],{cwd:root,env});
  assert.throws(()=>execFileSync(process.execPath,[script,join(root,'out'),'R001'],{cwd:root,env}));
 }finally{rmSync(root,{recursive:true,force:true})}
});
