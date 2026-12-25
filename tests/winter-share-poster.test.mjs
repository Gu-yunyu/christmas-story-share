import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canSharePoster,
  renderInvitationPoster,
  safeShareUrl,
  saveInvitationPoster,
} from '../src/winter/sharePoster.js';

function fixtureCanvasFactory() {
  const canvases = [];
  return {
    canvases,
    create(role) {
      const texts = [], images = [], fills = [];
      const gradient = {addColorStop() {}};
      const context = {
        texts, images, fills,
        beginPath() {}, moveTo() {}, lineTo() {}, arcTo() {}, closePath() {},
        save() {}, restore() {}, translate() {}, clip() {}, stroke() {},
        arc() {}, fill() {},
        createLinearGradient() { return gradient; },
        createRadialGradient() { return gradient; },
        measureText(value) { return {width: String(value).length * 12}; },
        fillText(value) { texts.push(String(value)); },
        fillRect(...args) { fills.push(args); },
        drawImage(...args) { images.push(args); },
      };
      const canvas = {
        role, width: 0, height: 0, context,
        getContext() { return context; },
        toBlob(callback, type) { callback(new Blob(['PNG'], {type})); },
      };
      canvases.push(canvas);
      return canvas;
    },
  };
}

test('只有有效 HTTPS 公开地址生成二维码，localhost 和内网地址始终留在本机预览',()=>{
  assert.equal(safeShareUrl('https://gift.example/r001'),'https://gift.example/r001');
  for (const value of [
    'http://gift.example/r001','http://localhost:5174/','https://localhost/x',
    'https://preview.localhost/x','http://127.0.0.1:5174/','https://192.168.1.10/x',
    'https://10.0.0.7/x','https://172.20.1.2/x','https://user:pass@gift.example/',
    'not a URL',
  ]) assert.equal(safeShareUrl(value),'',value);
});

test('邀请海报为 1080×1920，只绘制白名单字段并为正式路径生成有边距二维码',async()=>{
  const fixture=fixtureCanvasFactory();
  const calls=[];
  const qrCode={async toCanvas(canvas,url,options){
    calls.push({canvas,url,options});
  }};
  const scene={width:1600,height:900};
  const poster=await renderInvitationPoster({
    title:'To Someone Special',greeting:'Merry Christmas',invitation:'有一场雪，想和你看。',
    signer:'稷',shareUrl:'https://gift.example/r001/',
    coverCanvas:scene,wish:'PRIVATE WISH',secret:'PRIVATE CUE',letter:'PRIVATE LETTER',
    dialogues:['PRIVATE DIALOGUE'],
    canvasFactory:role=>fixture.create(role),qrCode,fonts:null,
  });
  assert.equal(poster.canvas.width,1080);
  assert.equal(poster.canvas.height,1920);
  assert.equal(poster.hasQr,true);
  assert.equal(poster.status,'ready');
  assert.equal(poster.shareUrl,'https://gift.example/r001/');
  assert.equal(calls.length,1);
  assert.equal(calls[0].url,poster.shareUrl);
  assert.equal(calls[0].options.margin,3);
  assert.equal(calls[0].options.errorCorrectionLevel,'Q');
  assert.deepEqual(fixture.canvases[0].context.images[0][0],scene);
  const visible=fixture.canvases[0].context.texts.join('|');
  assert.match(visible,/To Someone Special/);
  assert.match(visible,/Merry Christmas/);
  assert.match(visible,/有一场雪/);
  assert.match(visible,/稷/);
  assert.doesNotMatch(visible,/PRIVATE/);
});

test('未发布邀请和非安全 URL 显示本地状态且完全不尝试二维码',async()=>{
  const fixture=fixtureCanvasFactory();
  let qrCalls=0;
  const poster=await renderInvitationPoster({
    title:'To Someone Special',shareUrl:'http://127.0.0.1:5176/',
    canvasFactory:role=>fixture.create(role),
    qrCode:{toCanvas(){qrCalls++}},fonts:null,
  });
  assert.equal(poster.status,'unpublished');
  assert.equal(poster.hasQr,false);
  assert.equal(poster.shareUrl,'');
  assert.equal(qrCalls,0);
  assert.match(fixture.canvases[0].context.texts.join('|'),/尚未发布/);
});

test('邀请文字会裁去控制符并限制长度，不支持内容不得通过额外字段流入画面',async()=>{
  const fixture=fixtureCanvasFactory();
  const result=await renderInvitationPoster({
    title:'<title>\u0000'.repeat(30),invitation:'普通邀请\n'.repeat(50),
    wish:'秘密告白',letter:'私信',voiceCues:['秘密暗号'],dialogue:'隐藏对白',
    canvasFactory:role=>fixture.create(role),fonts:null,
    qrCode:{toCanvas:async()=>{}},
  });
  const texts=fixture.canvases[0].context.texts.join('|');
  assert.doesNotMatch(texts,/秘密|私信|隐藏对白/);
  assert.doesNotMatch(texts,/\\u0000/);
  assert.equal(texts.length<1600,true);
  assert.equal(result.hasQr,false);
});

test('导出 PNG，可选系统分享；用户取消分享不会意外保存到磁盘',async()=>{
  const fixture=fixtureCanvasFactory();
  const poster=await renderInvitationPoster({
    canvasFactory:role=>fixture.create(role),fonts:null,qrCode:{toCanvas:async()=>{}},
  });
  let shared=0, appends=0, revokes=0;
  const nav={canShare:()=>true,async share({files}){shared++;assert.equal(files[0].type,'image/png')}};
  const doc={body:{append(){appends++}},createElement(){return {click(){},remove(){}}}};
  const urlApi={createObjectURL:()=> 'blob:poster',revokeObjectURL:()=>revokes++};
  const result=await saveInvitationPoster({
    canvas:poster.canvas,share:true,navigatorRef:nav,documentRef:doc,urlApi,
  });
  assert.equal(result.outcome,'shared');
  assert.equal(result.blob.type,'image/png');
  assert.equal(shared,1);
  assert.equal(appends,0);
  const cancelled=await saveInvitationPoster({
    canvas:poster.canvas,share:true,
    navigatorRef:{canShare:()=>true,share:()=>Promise.reject(Object.assign(new Error(),{name:'AbortError'}))},
    documentRef:doc,urlApi,
  });
  assert.equal(cancelled.outcome,'cancelled');
  assert.equal(appends,0);
  const downloaded=await saveInvitationPoster({
    canvas:poster.canvas,share:false,navigatorRef:{},documentRef:doc,urlApi,
  });
  assert.equal(downloaded.outcome,'downloaded');
  assert.equal(appends,1);
  assert.equal(revokes,1);
});

test('移动设备不支持文件分享时显示长按保存操作，不强制下载',async()=>{
  const fixture=fixtureCanvasFactory();
  const poster=await renderInvitationPoster({
    canvasFactory:role=>fixture.create(role),fonts:null,
    qrCode:{toCanvas:async()=>{}},
  });
  let appended=0;
  const result=await saveInvitationPoster({
    canvas:poster.canvas,blob:poster.blob,share:true,mobile:true,
    navigatorRef:{share:undefined},documentRef:{body:{append(){appended++}}},
    urlApi:{createObjectURL:()=> 'blob:poster',revokeObjectURL(){}},
  });
  assert.equal(result.outcome,'long-press');
  assert.match(result.message,/长按/);
  assert.equal(appended,0);
});

test('文件分享能力按浏览器实际结果判断，不支持时提供长按保存提示',()=>{
  const image=new File(['png'],'invite.png',{type:'image/png'});
  assert.equal(canSharePoster(image,{canShare:()=>false,share:()=>{}}),false);
  assert.equal(canSharePoster(image,{canShare:()=>true,share:()=>{}}),true);
  assert.equal(canSharePoster(image,{}),false);
});
