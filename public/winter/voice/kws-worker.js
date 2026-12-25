// Classic Worker. Emscripten resolves both the virtual model filesystem
// (.data) and WebAssembly relative to this worker even on a Pages subpath.
let spotter, stream, active, inputRate;
function releaseStream() {
  stream?.free();
  stream = null;
  active = null;
}
function fatal() {
  self.postMessage({type:'error'});
  self.close();
}
self.Module = {
  locateFile: name => new URL('runtime/'+name, self.location.href).href,
  onRuntimeInitialized: () => self.postMessage({type:'loaded'}),
  onAbort: fatal,
  print() {},
  printErr() {},
};
self.onunhandledrejection = event => {event.preventDefault(); fatal()};
importScripts('./runtime/sherpa-onnx-kws.js', './runtime/sherpa-onnx-wasm-kws-main.js');

function configure(keywords) {
  const file = role => './'+role+'-epoch-12-avg-2-chunk-16-left-64.onnx';
  releaseStream();
  spotter?.free();
  spotter = createKws(self.Module, {
    modelConfig:{
      transducer:{encoder:file('encoder'), decoder:file('decoder'), joiner:file('joiner')},
      tokens:'./tokens.txt', provider:'cpu', numThreads:1, debug:0, modelingUnit:'cjkchar',
    },
    keywords:'', keywordsBuf:keywords, keywordsBufSize:self.Module.lengthBytesUTF8(keywords),
    maxActivePaths:4, numTrailingBlanks:1, keywordsScore:1, keywordsThreshold:0.3,
  });
  if (!spotter.handle) throw new Error('KWS');
  self.postMessage({type:'ready'});
}

self.onmessage = ({data}) => {
  try {
    const {type,id} = data;
    if (type === 'configure') return configure(data.keywords);
    if (type === 'start') {
      releaseStream();
      stream = spotter.createStream();
      if (!stream.handle) throw new Error('KWS stream');
      active = id;
      // sherpa-onnx maintains a continuous resampler across input chunks.
      inputRate = data.rate;
      return;
    }
    if (!stream || active !== id) return;
    if (type === 'stop') return releaseStream();
    if (type === 'samples') {
      stream.acceptWaveform(inputRate, data.samples);
    } else if (type === 'finish') {
      // Flush trailing blanks without keeping the microphone open longer.
      stream.acceptWaveform(inputRate, new Float32Array(Math.ceil(inputRate * .65)));
      stream.inputFinished();
    } else return;
    while (spotter.isReady(stream)) {
      spotter.decode(stream);
      const hit = spotter.getResult(stream).keyword?.match(/^cue(\d+)$/);
      if (hit) {
        releaseStream();
        self.postMessage({type:'result',id,index:Number(hit[1])});
        return;
      }
    }
    if (type === 'finish') {
      releaseStream();
      self.postMessage({type:'result',id,index:-1});
    }
  } catch {
    fatal();
  }
};
