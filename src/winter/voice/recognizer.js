const resource = name => new URL('winter/voice/'+name,document.baseURI).href;
const stopTracks = stream => stream?.getTracks().forEach(track=>track.stop());

// Hold only the model between attempts. Every attempt owns a fresh audio
// graph, native stream and id so a late permission grant or result is harmless.
export function createRecognizer(song) {
  let worker, loading, cancelLoad, session, nextId=0, generation=0;
  let status={state:'missing'}, triggers=[], key='';

  function releaseInput(s) {
    clearTimeout(s.timer);
    if(s.input) {
      s.input.port.onmessage=null;
      s.input.port.close();
      s.input.disconnect();
      s.input=null;
    }
    s.source?.disconnect();
    stopTracks(s.stream);
    s.stream=null;
    s.context?.close().catch(()=>{});
    s.context=null;
    if(s.music){
      song.volume=s.music.volume;
      song.muted=s.music.muted;
      s.music=null;
    }
  }
  function cancel() {
    const s=session;
    session=null;
    if(!s)return;
    releaseInput(s);
    worker?.postMessage({type:'stop',id:s.id});
  }
  function finish(reason,index) {
    if(!session)return;
    const {onEnd}=session;
    cancel();
    onEnd(reason,triggers[index]?.effect);
  }
  function reset() {
    ++generation;
    cancel();
    cancelLoad?.();
    worker?.terminate();
    worker=loading=cancelLoad=null;
    status={state:'missing'};
  }
  function configure(list) {
    const updated=JSON.stringify(list.map(t=>[t.phrase,t.effect]));
    if(updated===key)return;
    reset();
    key=updated;
    triggers=list;
    if(!list.length)status.detail='当前没有启用的语音暗号。';
  }
  function prepare() {
    if(status.state==='ready'||!triggers.length)return Promise.resolve(status);
    if(loading)return loading;
    const version=++generation;
    status={state:'loading'};
    loading=import('./keywords.js').then(({keywordTable})=>{
      if(version!==generation)return;
      const {keywords,skipped}=keywordTable(triggers);
      if(!keywords)throw new Error('keywords');
      return new Promise((resolve,reject)=>{
        const instance=worker=new Worker(resource('kws-worker.js'));
        const timeout=setTimeout(fail,45000);
        cancelLoad=()=>{clearTimeout(timeout);resolve()};
        function fail(){
          if(version!==generation)return;
          clearTimeout(timeout);
          if(status.state==='ready'){
            finish('model');
            reset();
            status={state:'error'};
          }else reject(new Error('KWS'));
        }
        instance.onerror=instance.onmessageerror=fail;
        instance.onmessage=({data})=>{
          if(version!==generation)return;
          switch(data.type){
            case 'loaded':instance.postMessage({type:'configure',keywords});break;
            case 'ready':
              status={state:'ready',detail:skipped
                ? '模型已载入。'+skipped+' 条暗号同音或不支持，请改用不同读音的中文，也可点选。' : ''};
              cancelLoad();
              break;
            case 'result':
              if(data.id===session?.id)finish(triggers[data.index]?'hit':'miss',data.index);
              break;
            case 'error':fail();break;
          }
        };
      });
    }).catch(error=>{
      if(version!==generation)return;
      worker?.terminate();
      worker=null;
      status={state:'error',detail:error.message==='keywords'?'请设置可识别的中文暗号，当前可使用点选。':''};
    }).finally(()=>{
      if(version===generation)loading=cancelLoad=null;
    });
    return loading;
  }

  async function listen({seconds,onStart,onLevel,onEnd}) {
    cancel();
    const s=session={id:++nextId,onEnd};
    // AudioContext resume needs the original gesture on mobile. Start
    // capture only after the model is ready, never during page preparation.
    try {
      if(!navigator.mediaDevices?.getUserMedia || !window.AudioContext || !window.AudioWorkletNode)
        return finish('unsupported');
      const context=s.context=new AudioContext({latencyHint:'interactive'});
      s.timer=setTimeout(()=>{if(session===s)finish('unavailable')},45000);
      // Request the microphone in the same gesture turn as the camera
      // coordinator. Its permission prompt can complete while the local KWS
      // model and AudioWorklet are prepared in parallel.
      const capture=navigator.mediaDevices.getUserMedia({
        video:false,audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:false},
      }).then(stream=>{
        if(session!==s){stopTracks(stream);return null}
        return stream;
      });
      await Promise.all([context.resume(),context.audioWorklet.addModule(resource('capture.js')),prepare(),capture]);
      if(session!==s)return;
      const stream=await capture;
      if(stream)s.stream=stream;
      if(status.state!=='ready')return finish('model');
      if(!stream)return;
      if(session!==s)return stopTracks(stream);
      s.stream=stream;
      const track=stream.getAudioTracks()[0];
      if(!track||track.readyState==='ended')return finish('unavailable');
      track.onended=()=>{if(session===s)finish('unavailable')};
      s.music={volume:song.volume,muted:song.muted};
      song.volume=s.music.volume*.12;
      if(song.volume>s.music.volume*.2)song.muted=true; // Fixed-volume browsers
      s.source=context.createMediaStreamSource(stream);
      s.input=new AudioWorkletNode(context,'snow-input',{numberOfOutputs:0,channelCount:1,channelCountMode:'explicit'});
      s.input.onprocessorerror=()=>{if(session===s)finish('unavailable')};
      worker.postMessage({type:'start',id:s.id,rate:context.sampleRate});
      s.input.port.onmessage=({data:samples})=>{
        if(session!==s||!s.input)return;
        let power=0;
        for(const value of samples) power+=value*value;
        const rms=Math.sqrt(power/samples.length);
        onLevel(Math.min(1,Math.sqrt(rms*9)));
        worker.postMessage({type:'samples',id:s.id,samples},[samples.buffer]);
      };
      s.source.connect(s.input);
      clearTimeout(s.timer);
      s.timer=setTimeout(()=>{
        if(session!==s)return;
        releaseInput(s);
        worker.postMessage({type:'finish',id:s.id});
        s.timer=setTimeout(()=>{if(session===s)finish('miss')},1800);
      },seconds*1000);
      onStart();
    }catch(error){
      if(session===s)finish(error.name==='NotAllowedError'?'denied':'unavailable');
    }
  }

  return {configure,prepare,listen,cancel,dispose:reset,get status(){return status}};
}
