/* vite.config.js inserts only local files from this version's production build. */
const BUILD_ID='__BUILD_ID__';
const BUILD_COMPLETE=__BUILD_COMPLETE__;
const CORE_FILES=__CORE_FILES__;
const BUILD_VOICE_FILES=__VOICE_FILES__;
const scopeUrl=new URL(self.registration.scope);
const prefix='snow-night:'+scopeUrl.pathname+':';
const coreCache=prefix+'core-'+BUILD_ID;
const voiceCache=prefix+'voice-'+BUILD_ID;
const absolute=path=>new URL(path,scopeUrl).href;
const coreUrls=CORE_FILES.map(absolute);
const voiceUrls=BUILD_VOICE_FILES.map(absolute);
const indexUrl=absolute('index.html');
const files=new Map([...coreUrls.map(url=>[url,coreCache]),...voiceUrls.map(url=>[url,voiceCache])]);
const listeners=new Set();
let preparing;

const fresh=url=>new Request(url,{cache:'reload',credentials:'same-origin'});
const status=(state,cached=0,detail='')=>({
  type:'VOICE_CACHE_STATUS',build:BUILD_ID,state,cached,total:files.size,detail,
});

async function inspect(){
  const missing=[];
  for(const [name,urls] of [[coreCache,coreUrls],[voiceCache,voiceUrls]]){
    const cache=await caches.open(name);
    const present=new Set((await cache.keys()).map(request=>request.url));
    for(const url of urls)if(!present.has(url))missing.push(url);
  }
  return missing;
}

async function offlineStatus(){
  const missing=await inspect();
  if(!BUILD_COMPLETE)return status('error',files.size-missing.length,'网站构建缺少素材，请补齐后重新构建。');
  return status(missing.length?'missing':'ready',files.size-missing.length);
}

function failed(error,cached=0){
  const detail=error?.name==='QuotaExceededError'
    ? '可用空间不足，请腾出空间后重新准备。'
    : '离线资源尚未完整，请联网后重新准备。';
  return status('error',cached,detail);
}

async function prepare(){
  let cached=0;
  try{
    // If storage was evicted, restore missing scene files before downloading
    // the larger optional recognizer. Subscribed tabs share a single transfer.
    const missing=await inspect();
    cached=files.size-missing.length;
    for(const url of missing){
      for(const listener of listeners)listener.postMessage(status('loading',cached));
      const cache=await caches.open(files.get(url));
      const response=await fetch(fresh(url));
      if(response.status!==200 || response.type==='opaque' ||
        (url!==indexUrl && response.headers.get('content-type')?.includes('text/html'))){
        throw new Error('资源缺失');
      }
      await cache.put(url,response);
      cached++;
    }
    return offlineStatus();
  }catch(error){return failed(error,cached)}
}

self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(coreCache);
    await cache.addAll(coreUrls.map(fresh));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    for(const key of await caches.keys()){
      if(key.startsWith(prefix)&&key!==coreCache&&key!==voiceCache)await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message',event=>{
  const type=event.data?.type;
  const target=event.ports[0]||event.source;
  if(type==='GET_VOICE_STATUS'){
    event.waitUntil(offlineStatus().catch(error=>failed(error)).then(result=>target?.postMessage(result)));
  }else if(type==='PREPARE_VOICE'){
    if(target)listeners.add(target);
    preparing??=prepare().catch(error=>failed(error)).finally(()=>{preparing=null});
    event.waitUntil(preparing.then(result=>target?.postMessage(result)).finally(()=>listeners.delete(target)));
  }
});

// A media seek asks for just one slice. Keep the complete 200 response in
// Cache Storage, never a 206 response that would truncate the next replay.
async function byteRange(response,range){
  const match=/^bytes=(\d*)-(\d*)$/i.exec(range);
  if(!match || (!match[1]&&!match[2]))return response;
  const blob=await response.blob();
  const size=blob.size;
  const start=match[1]?Number(match[1]):Math.max(0,size-Number(match[2]));
  const end=match[1]&&match[2]?Math.min(size-1,Number(match[2])):size-1;
  if(start>=size||start>end){
    return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}});
  }
  return new Response(blob.slice(start,end+1),{status:206,headers:{
    'Accept-Ranges':'bytes','Content-Range':'bytes '+start+'-'+end+'/'+size,
    'Content-Length':String(end-start+1),'Content-Type':blob.type||'application/octet-stream',
  }});
}

self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET'||new URL(request.url).origin!==scopeUrl.origin)return;
  const navigate=request.mode==='navigate'&&request.url.startsWith(scopeUrl.href);
  const key=navigate&&!files.has(request.url)?indexUrl:request.url;
  if(!files.has(key))return;
  event.respondWith((async()=>{
    const cache=await caches.open(files.get(key)).catch(()=>null);
    const cached=await cache?.match(key,{ignoreVary:true}).catch(()=>null);
    if(cached){
      const range=request.headers?.get('range');
      return range?byteRange(cached,range):cached;
    }
    // An interrupted or manually cleared cache must never block online play.
    return fetch(request);
  })());
});
