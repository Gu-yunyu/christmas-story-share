import {
  cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync,
  rmSync, writeFileSync,
} from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';

const root=resolve(import.meta.dirname,'..');
const out=resolve(root,process.argv[2]||'.work/releases');
const id=String(process.argv[3]||'R001').toUpperCase();
const settingsFile=process.argv[4]?resolve(root,process.argv[4]):'';
if(!/^R\d{3,}$/.test(id))throw new Error('版本号需为 R001 格式');
mkdirSync(out,{recursive:true});
const target=join(out,id);
if(existsSync(target))throw new Error('历史版本已存在，拒绝覆盖 '+id);

function manifestFor(directory){
  const html=readFileSync(join(directory,'index.html'));
  const snapshotPath=join(directory,'winter','fixed-share.json');
  const hash=createHash('sha256').update(html);
  if(existsSync(snapshotPath))hash.update(readFileSync(snapshotPath));
  return {
    id,createdAt:new Date().toISOString(),path:id+'/',commit:process.env.GIT_COMMIT||'',
    buildId:hash.digest('hex').slice(0,16),status:'local-only',
  };
}

function writeReleaseIndex(manifest){
  const index=join(out,'releases.json');
  let list=[];
  if(existsSync(index)){
    const parsed=JSON.parse(readFileSync(index,'utf8'));
    list=Array.isArray(parsed.versions)?parsed.versions:[];
  }
  if(list.some(item=>item.id===id))throw new Error('历史版本清单已包含 '+id+'，拒绝覆盖');
  const temporary=index+'.'+process.pid+'.tmp';
  writeFileSync(temporary,JSON.stringify({versions:[...list,manifest]},null,2));
  renameSync(temporary,index);
}

if(settingsFile){
  if(!existsSync(settingsFile))throw new Error('找不到固定分享快照 '+settingsFile);
  const staging=mkdtempSync(join(out,'.pending-'+id+'-'));
  const dist=join(staging,'site');
  try{
    const vite=join(root,'node_modules','vite','bin','vite.js');
    if(!existsSync(vite))throw new Error('缺少本地 Vite。请先在版本3目录运行 npm install。');
    execFileSync(process.execPath,[vite,'build','--mode','viewer','--outDir',dist,'--emptyOutDir'],{
      cwd:root,stdio:'inherit',
      env:{...process.env,WINTER_SNAPSHOT_FILE:settingsFile,WINTER_PAGES:'0'},
    });
    const manifest=manifestFor(dist);
    writeFileSync(join(dist,'release.json'),JSON.stringify(manifest,null,2));
    cpSync(dist,target,{recursive:true});
    writeReleaseIndex(manifest);
    console.log(JSON.stringify(manifest));
  }catch(error){
    if(existsSync(target))rmSync(target,{recursive:true,force:true});
    throw error;
  }finally{
    rmSync(staging,{recursive:true,force:true});
  }
  process.exit(0);
}

// Retain the simple dist-copy form for previously prepared builds.
const dist=process.env.WINTER_DIST?resolve(process.env.WINTER_DIST):join(root,'dist');
if(!existsSync(dist))throw new Error('请先 npm run build');
const staging=mkdtempSync(join(out,'.pending-'+id+'-'));
try{
  const site=join(staging,'site');
  cpSync(dist,site,{recursive:true});
  const manifest=manifestFor(site);
  writeFileSync(join(site,'release.json'),JSON.stringify(manifest,null,2));
  cpSync(site,target,{recursive:true});
  writeReleaseIndex(manifest);
  console.log(JSON.stringify(manifest));
}catch(error){
  if(existsSync(target))rmSync(target,{recursive:true,force:true});
  throw error;
}finally{
  rmSync(staging,{recursive:true,force:true});
}
