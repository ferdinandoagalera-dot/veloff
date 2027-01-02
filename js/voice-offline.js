import { uuid } from './util.js';
import { VoiceGate } from './voice-gate.js';
import { VOICE_WORDS } from './voice-words.js';

// Reconhecimento de voz dentro do aparelho (Vosk em WebAssembly, num worker). Nenhum áudio sai do celular.
// O modelo (31 MB) é baixado uma vez; o próprio worker o guarda no IndexedDB.
const WORKER_URL = new URL('./voice-worker.js', import.meta.url).href;
const MODEL_URL = new URL('../vendor/vosk/vosk-model-small-pt-0.3.bin', import.meta.url).href;
const WORKLET_URL = new URL('./voice-worklet.js', import.meta.url).href;

// Só as palavras da lista. "[unk]" recolhe todo o resto para a conversa no carro não virar comando.
const GRAMMAR = JSON.stringify([...VOICE_WORDS, '[unk]']);

// Com ruído de estrada o fim da fala demora a ser detectado: comando parado por este tempo já vale.
const STABLE_MS = 600;
// Celular lento: com esta quantidade de blocos na fila (~5 s), descarta áudio em vez de atrasar.
const MAX_QUEUE = 40;

let worker = null;
let loading = null;
let status = 'idle';
let progress = null;
let session = null;
const statusListeners = new Set();

function setStatus(next) {
  status = next;
  for (const fn of statusListeners) fn(next);
}

export function offlineVoiceStatus() {
  return status;
}

// Parte do pacote já baixada, de 0 a 1. null quando não há download: o pacote já está no aparelho.
export function offlineVoiceProgress() {
  return progress;
}

export function onOfflineVoiceStatus(fn) {
  statusListeners.add(fn);
}

export function offlineVoiceSupported() {
  return typeof Worker !== 'undefined' && typeof WebAssembly !== 'undefined'
    && typeof AudioWorkletNode !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
}

// Carrega o modelo. Devolve true quando está pronto; em falha, a próxima chamada tenta de novo.
export function loadOfflineVoice() {
  if (!offlineVoiceSupported()) return Promise.resolve(false);
  if (loading) return loading;
  progress = null;
  setStatus('loading');
  loading = new Promise((resolve) => {
    const w = new Worker(WORKER_URL);
    const settle = (ok) => {
      if (status !== 'loading') return;
      if (ok) worker = w;
      else {
        w.terminate();
        loading = null;
      }
      setStatus(ok ? 'ready' : 'error');
      resolve(ok);
    };
    w.onerror = () => settle(false);
    w.onmessage = ({ data }) => {
      if (data?.event === 'progress') {
        progress = data.progress;
        setStatus('loading');
      } else if (data?.event === 'load') settle(data.result === true);
      else if (data?.event === 'error' && !data.recognizerId) settle(false);
      else session?.handle(data);
    };
    w.postMessage({ action: 'set', key: 'logLevel', value: -1 });
    w.postMessage({ action: 'load', modelUrl: MODEL_URL });
  });
  return loading;
}

class Session {
  constructor({ free, onText, onError, onListening, isMuted }) {
    this.free = free;
    this.onText = onText;
    this.onError = onError;
    this.onListening = onListening;
    this.isMuted = isMuted;
    this.closed = false;
    this.id = null;
    this.queued = 0;
    this.partial = '';
    this.partialAt = 0;
    this.gate = new VoiceGate();
    this.open();
  }

  async open() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        // Sem cancelamento de eco: no Android ele põe o celular em modo de chamada e abafa o som do app.
        audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
      this.stream = stream;
      if (this.closed) { this.release(); return; }
      const track = stream.getAudioTracks()[0];
      track?.addEventListener('ended', () => this.fail('audio-capture'));
      // O sistema silencia o microfone, por exemplo, durante uma ligação.
      track?.addEventListener('mute', () => this.notifyListening());
      track?.addEventListener('unmute', () => this.notifyListening());
      this.ctx = new AudioContext({ sampleRate: 16000 });
      this.ctx.addEventListener('statechange', () => this.notifyListening());
      await this.ctx.audioWorklet.addModule(WORKLET_URL);
      if (this.closed) { this.release(); return; }
      const source = this.ctx.createMediaStreamSource(stream);
      const node = new AudioWorkletNode(this.ctx, 'voice-capture', { numberOfInputs: 1, numberOfOutputs: 1 });
      node.port.onmessage = ({ data }) => this.feed(data);
      source.connect(node);
      node.connect(this.ctx.destination);
      this.createRecognizer();
      this.notifyListening();
      // Sem um toque na tela o navegador pode segurar o áudio: o primeiro toque libera.
      if (this.ctx.state !== 'running') {
        const resume = () => this.ctx?.resume().catch(() => {});
        document.addEventListener('pointerdown', resume, { once: true, passive: true });
        resume();
      }
    } catch (err) {
      this.fail(err?.name === 'NotAllowedError' ? 'not-allowed' : 'audio-capture');
    }
  }

  // Só conta como ouvindo quando o áudio do microfone chega mesmo ao reconhecedor.
  notifyListening() {
    if (this.closed) return;
    const track = this.stream?.getAudioTracks()[0];
    this.onListening(Boolean(this.id) && this.ctx?.state === 'running' && track?.muted === false);
  }

  createRecognizer() {
    this.id = uuid();
    this.queued = 0;
    this.partial = '';
    worker.postMessage({
      action: 'create', recognizerId: this.id, sampleRate: this.ctx.sampleRate,
      grammar: this.free ? undefined : GRAMMAR,
    });
  }

  removeRecognizer() {
    if (this.id) worker.postMessage({ action: 'remove', recognizerId: this.id });
    this.id = null;
  }

  // free = fala livre (descrição do ponto); senão, só as palavras da lista.
  setFree(free) {
    if (this.closed || this.free === free) return;
    this.free = free;
    if (!this.id) return;
    this.removeRecognizer();
    this.createRecognizer();
  }

  feed(samples) {
    if (this.closed || !this.id) return;
    if (this.isMuted()) {
      this.gate.reset();
      return;
    }
    const { send, end } = this.gate.push(samples);
    for (const data of send) {
      if (this.queued >= MAX_QUEUE) break;
      this.queued += 1;
      worker.postMessage({
        action: 'audioChunk', data, recognizerId: this.id, sampleRate: this.ctx.sampleRate,
      }, [data.buffer]);
    }
    if (end) this.finish();
  }

  finish() {
    this.queued += 1;
    worker.postMessage({ action: 'retrieveFinalResult', recognizerId: this.id });
  }

  handle(msg) {
    if (this.closed || msg?.recognizerId !== this.id) return;
    this.queued = Math.max(0, this.queued - 1);
    const clean = (text) => String(text || '').replace(/\[unk\]/g, ' ').replace(/\s+/g, ' ').trim();
    if (msg.event === 'partialresult') {
      const text = clean(msg.result?.partial);
      if (text !== this.partial) {
        this.partial = text;
        this.partialAt = Date.now();
        if (text) this.onText(text, false);
      } else if (text && !this.free && Date.now() - this.partialAt >= STABLE_MS) {
        this.partialAt = Infinity;
        this.finish();
      }
    } else if (msg.event === 'result') {
      this.partial = '';
      const text = clean(msg.result?.text);
      // pure = só palavras da lista. Com fala estranha no meio, é conversa e não comando.
      if (text) this.onText(text, true, !/\[unk\]/.test(msg.result.text));
    }
  }

  fail(code) {
    if (this.closed) return;
    this.abort();
    this.onError(code);
  }

  release() {
    this.stream?.getTracks().forEach((track) => track.stop());
    this.ctx?.close().catch(() => {});
    this.stream = null;
    this.ctx = null;
  }

  abort() {
    if (this.closed) return;
    this.closed = true;
    if (session === this) session = null;
    this.removeRecognizer();
    this.release();
  }
}

// Abre o microfone e começa a ouvir. Só chame com offlineVoiceStatus() === 'ready'.
export function listenOffline(options) {
  session?.abort();
  session = new Session(options);
  return session;
}
