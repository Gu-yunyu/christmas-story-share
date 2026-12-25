// No output node. Transfer ~50 ms of mono PCM at a time, never record a clip.
class SnowInput extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Float32Array(Math.round(sampleRate / 20));
    this.offset = 0;
  }
  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel) return true;
    for (let i = 0; i < channel.length; ++i) {
      this.buffer[this.offset++] = channel[i];
      if (this.offset === this.buffer.length) {
        const samples = this.buffer;
        this.buffer = new Float32Array(samples.length);
        this.offset = 0;
        this.port.postMessage(samples, [samples.buffer]);
      }
    }
    return true;
  }
}
registerProcessor('snow-input', SnowInput);
