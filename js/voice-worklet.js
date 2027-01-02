// Junta o áudio do microfone em blocos e já entrega na escala que o Vosk espera (int16 em float).
const CHUNK = 2048;

class VoiceCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Float32Array(CHUNK);
    this.size = 0;
  }

  process(inputs) {
    const input = inputs[0]?.[0];
    if (!input) return true;
    for (let i = 0; i < input.length; i++) {
      this.buffer[this.size++] = input[i] * 0x8000;
      if (this.size === CHUNK) {
        this.port.postMessage(this.buffer, [this.buffer.buffer]);
        this.buffer = new Float32Array(CHUNK);
        this.size = 0;
      }
    }
    return true;
  }
}

registerProcessor('voice-capture', VoiceCapture);
