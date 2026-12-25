import test from 'node:test';
import assert from 'node:assert/strict';
import { collage, albumFrame, photoRegions } from '../src/winter/albumLayout.js';
import { albumPlan } from '../src/winter/settingsModel.js';
import { beat, cues, score } from '../src/winter/score.js';
import { loadMemories } from '../src/winter/Memories.js';

const area=points=>Math.abs(points.reduce((sum,p,i)=>{
  const q=points[(i+1)%points.length];return sum+p[0]*q[1]-q[0]*p[1];
},0))/2;

test('1至24张各自占据一个不重复拼贴区域，横竖屏总面积完整',()=>{
  for(const [w,h] of [[1366,768],[390,844],[320,854]])for(let count=1;count<=24;count++){
    const tiles=collage(w,h,count);
    assert.equal(tiles.length,count);
    assert.equal(new Set(tiles.map(t=>JSON.stringify(t.points))).size,count);
    assert.ok(Math.abs(tiles.reduce((sum,t)=>sum+area(t.points),0)-w*h)<1e-6);
    for(const tile of tiles)for(const [x,y] of tile.points){
      assert.ok(x>=-1e-8&&x<=w+1e-8&&y>=-1e-8&&y<=h+1e-8);
    }
  }
  assert.deepEqual(collage(1366,768,0),[]);
});

test('自适应组保持原顺序、歌曲总时长和整拍边界',()=>{
  for(let count=1;count<=24;count++){
    const plan=albumPlan(count);
    assert.deepEqual(plan.groups.flat(),Array.from({length:count},(_,i)=>i));
    const starts=new Map();
    for(let t=cues.album;t<cues.full;t+=.037){
      const frame=albumFrame(plan,t);
      assert.ok(frame.indices.length>=1&&frame.indices.length<=2);
      assert.ok(frame.enter>=0&&frame.enter<=1&&frame.leave>=0&&frame.leave<=1);
      starts.set(frame.index,frame.start);
      assert.ok(frame.duration>=beat*5-1e-8);
    }
    assert.equal(starts.size,plan.groups.length);
    for(const start of starts.values())assert.ok(Math.abs((start-cues.album)/beat-Math.round((start-cues.album)/beat))<1e-8);
    assert.equal(albumFrame(plan,cues.full).done,true);
    assert.equal(albumFrame(plan,cues.scatter).done,true);
  }
  assert.equal(albumFrame(albumPlan(1),cues.album+1.5).enter,1);
  assert.equal(albumFrame(albumPlan(1),cues.album+10).leave,0);
  assert.equal(albumFrame(albumPlan(0),cues.album).done,true);
});

test('19至24张使用部分双张，每张图只参与一个组且横竖屏区域互不重叠',()=>{
  for(let count=19;count<=24;count++){
    const plan=albumPlan(count);
    assert.equal(plan.groups.length,18);
    assert.equal(plan.groups.filter(g=>g.length===2).length,count-18);
    assert.ok(plan.groups.some(g=>g.length===1));
  }
  for(const [w,h] of [[1366,768],[390,844]]){
    const [a,b]=photoRegions(w,h,2);
    assert.ok(w>h?a.x+a.w<b.x:a.y+a.h<b.y);
    for(const r of [a,b])assert.ok(r.x>=0&&r.y>=0&&r.x+r.w<=w&&r.y+r.h<=h);
  }
});

function fakeBrowser(){
  const originals={Image:globalThis.Image,document:globalThis.document};
  const loaded=[],calls=[],captions=[];
  const gradient=()=>({addColorStop(){}});
  function fakeCanvas(){
    const canvas={width:1,height:1};
    const context={canvas,globalAlpha:1,createLinearGradient:gradient,createRadialGradient:gradient,
      createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
      putImageData(){},save(){},restore(){},translate(){},rotate(){},scale(){},
      clearRect(){},fillRect(){},beginPath(){},closePath(){},lineTo(){},moveTo(){},
      rect(){},clip(){},stroke(){},fill(){},arc(){},
      drawImage(image){calls.push(image.src||'canvas')},
      fillText(text,x,y){captions.push({text,x,y,font:this.font})},
      measureText(text){return {width:Array.from(text).length*(parseFloat(this.font)||10)}}};
    canvas.getContext=()=>context;
    return canvas;
  }
  globalThis.document={createElement:()=>fakeCanvas()};
  globalThis.Image=class{
    width=800;height=600;
    set src(value){this._src=value;loaded.push(value);queueMicrotask(()=>value.includes('missing')?this.onerror?.():this.onload?.())}
    get src(){return this._src}
  };
  return {loaded,calls,captions,context:fakeCanvas().getContext('2d'),
    restore(){globalThis.Image=originals.Image;globalThis.document=originals.document}};
}

test('0上传保留12张默认插画，自定义用途不补默认相册或默认人物',async()=>{
  const browser=fakeBrowser();
  try{
    const defaults=await loadMemories();
    assert.equal(defaults.photos.length,12);
    assert.equal(defaults.treePhotos.length,6);
    assert.ok(defaults.portrait);
    browser.loaded.length=0;
    const custom=await loadMemories({customPhotos:true,photos:[],treePhotos:[],portrait:''});
    assert.equal(custom.photos.length,0);assert.equal(custom.treePhotos.length,0);assert.equal(custom.portrait,null);
    assert.deepEqual(custom.warnings,[]);
    assert.deepEqual(browser.loaded,['./memories/dust.webp']);
    for(const t of [50,70,115,120])custom.draw(browser.context,1366,768,{...score(t,0),time:t});
  }finally{browser.restore()}
});

test('照片用途独立，加载失败被过滤且保留正确配文，不混入默认插画',async()=>{
  const browser=fakeBrowser();
  try{
    const album=await loadMemories({customPhotos:true,
      portrait:{src:'portrait',caption:'主照片文字'},
      photos:[{src:'a',caption:'第一张文字'},{src:'missing',caption:'失败照片文字'},{src:'b',caption:'第三张文字'}],
      treePhotos:[{src:'tree'}]});
    assert.equal(album.portrait.src,'portrait');
    assert.deepEqual(album.photos.map(p=>p.src),['a','b']);
    assert.deepEqual(album.treePhotos.map(p=>p.src),['tree']);
    assert.deepEqual(album.captions,['第一张文字','第三张文字']);
    assert.equal(album.portraitCaption,'主照片文字');
    assert.equal(album.warnings.length,1);
    assert.ok(browser.loaded.every(url=>!/^\.\/memories\/\d/.test(url)));
    album.draw(browser.context,1366,768,{...score(50,2),time:50});
    assert.ok(browser.captions.some(p=>p.text==='主照片文字'));
    browser.captions.length=0;
    album.draw(browser.context,1366,768,{...score(cues.album+4,2),time:63});
    assert.deepEqual(browser.captions.map(p=>p.text),['第一张文字']);
    browser.captions.length=0;
    album.draw(browser.context,1366,768,{...score(cues.album+34,2),time:93});
    assert.deepEqual(browser.captions.map(p=>p.text),['第三张文字']);
  }finally{browser.restore()}
});

test('双张组实际同时绘制两张图片，并各自显示独立配文',async()=>{
  const browser=fakeBrowser();
  try{
    const photos=Array.from({length:24},(_,i)=>({src:'photo-'+i,caption:'独立配文'+i}));
    const album=await loadMemories({customPhotos:true,portrait:'main',photos,treePhotos:[]});
    for(const [w,h] of [[1366,768],[390,844]]){
      browser.calls.length=0;browser.captions.length=0;
      album.draw(browser.context,w,h,{...score(cues.album+1.5,24),time:60.5});
      assert.ok(browser.calls.includes('photo-0')&&browser.calls.includes('photo-1'));
      assert.deepEqual(browser.captions.map(p=>p.text),['独立配文0','独立配文1']);
      const [a,b]=browser.captions;
      assert.ok(w>h?a.x<b.x:a.y<b.y);
    }
    for(const t of [cues.full,cues.scatter+.5,cues.album+1.5]){
      album.draw(browser.context,1366,768,{...score(t,24),time:t});
    }
  }finally{browser.restore()}
});

test('合法600字长配文完整换行缩字，不截断尾部，也不越过照片区域',async()=>{
  const browser=fakeBrowser();
  try{
    const text='所有回忆都应当完整保留。'.repeat(49)+'最后一句也要显示';
    assert.ok(text.length<=600);
    const album=await loadMemories({customPhotos:true,photos:Array.from({length:24},(_,i)=>({src:'photo-'+i,caption:i===0?text:''})),treePhotos:[]});
    for(const [w,h] of [[1366,768],[390,844]]){
      browser.captions.length=0;
      album.draw(browser.context,w,h,{...score(cues.album+1.5,24),time:60.5});
      const output=browser.captions;
      assert.equal(output.map(line=>line.text).join(''),text);
      assert.ok(output.length>4);
      const region=photoRegions(w,h,2)[0];
      assert.ok(output[0].y>=region.y);
      assert.ok(output.at(-1).y<=region.y+region.h);
      assert.ok(output.every(line=>Array.from(line.text).length*parseFloat(line.font)<=region.w*.86+.001));
    }
  }finally{browser.restore()}
});
