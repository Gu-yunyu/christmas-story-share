// The dev server has live module URLs. Register only the built worker, after
// the first scene is available, so a production cache can never mask HMR.
export function createOffline(onChange=()=>{},isEnabled=()=>true) {
  let disposed=false, pending, background, cancelRequest;
  let services;
  // A restricted embedded browser can expose this property and still throw
  // on access. Cache support must never be a prerequisite for the scene.
  try { if(!import.meta.env.DEV && window.isSecureContext)services=navigator.serviceWorker }
  catch { services=null }
  const unavailable = import.meta.env.DEV
    ? '开发预览不缓存网页，请使用正式构建测试离线模式。'
    : !services || !('caches' in window) || !window.MessageChannel
      ? '当前环境不能离线缓存，请用支持离线访问的浏览器通过 HTTPS 打开。'
      : '';
  function update({state,detail,cached,total}){
    const messages={
      loading:total?'正在准备离线资源（'+cached+'/'+total+'）…':'正在准备离线资源…',
      ready:'离线就绪。此设备已缓存剧情、素材与语音模型。',
      missing:'离线资源不完整，请联网后重新准备。',
      error:'离线缓存失败，请检查网络与剩余空间后重试。',
    };
    const next={state,detail:detail||messages[state]};
    if(!disposed)onChange(next);
    return next;
  }
  const scope=new URL('./',document.baseURI).href;
  const enabled=()=>{
    try{return !!isEnabled()}catch{return false}
  };

  async function getWorker(){
    const entry=new URL('sw.js',scope).href;
    const reg=await services.register(entry,{scope,updateViaCache:'none'});
    const worker=reg.active||reg.installing||reg.waiting;
    if(!worker||worker.scriptURL!==entry)throw new Error('未找到离线服务');
    if(worker.state!=='activated'){
      await new Promise((resolve,reject)=>{
        function onState(){
          if(!['activated','redundant'].includes(worker.state))return;
          worker.removeEventListener('statechange',onState);
          if(worker.state==='activated')resolve();
          else reject(new Error('离线服务安装失败'));
        }
        worker.addEventListener('statechange',onState);
        onState();
      });
    }
    return worker;
  }

  function run(prepare){
    if(!enabled())return Promise.resolve(update({state:'missing',detail:'本版本暂未启用语音与手势互动。'}));
    if(disposed||unavailable)return Promise.resolve(update({state:'missing',detail:unavailable}));
    if(prepare)clearTimeout(background);
    if(pending){
      if(!prepare||pending.prepare)return pending.result;
      return pending.result.then(result=>result.state==='ready'?result:run(true));
    }
    if(prepare)update({state:'loading'});
    const result=new Promise(resolve=>{
      const {port1,port2}=new MessageChannel();
      let timeout,done=false;
      const finish=status=>{
        if(done)return;
        done=true;
        clearTimeout(timeout);
        port1.close();
        cancelRequest=null;
        resolve(update(status));
      };
      const resetTimeout=()=>{
        clearTimeout(timeout);
        timeout=setTimeout(()=>finish({state:'error'}),120000);
      };
      cancelRequest=()=>finish({state:'missing'});
      resetTimeout();
      port1.onmessage=({data})=>{
        if(data?.type!=='VOICE_CACHE_STATUS'||done)return;
        if(data.state==='loading'){update(data);resetTimeout()}
        else finish(data);
      };
      getWorker().then(worker=>{
        if(!done)worker.postMessage({type:prepare?'PREPARE_VOICE':'GET_VOICE_STATUS'},[port2]);
      }).catch(()=>finish({state:'error'}));
    }).finally(()=>{pending=null});
    pending={prepare,result};
    return result;
  }
  const prepare=()=>run(true);
  const check=()=>run(false);
  const visible=()=>{if(!document.hidden)check()};
  function dispose(){
    disposed=true;
    clearTimeout(background);
    cancelRequest?.();
    services?.removeEventListener('controllerchange',prepare);
    window.removeEventListener('online',prepare);
    window.removeEventListener('offline',check);
    document.removeEventListener('visibilitychange',visible);
  }
  if(unavailable)update({state:'missing',detail:unavailable});
  else if(enabled()) {
    services.addEventListener('controllerchange',prepare);
    window.addEventListener('online',prepare);
    window.addEventListener('offline',check);
    document.addEventListener('visibilitychange',visible);
    background=setTimeout(prepare,1000);
  }
  return {prepare,check,dispose};
}
