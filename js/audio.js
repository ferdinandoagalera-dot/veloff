export class AudioAlerts {
  constructor() {
    this.ctx = null;
    this.unlocked = false;
    this.queue = [];
    this.speaking = false;
    this.currentTimer = null;
    this.token = 0;
    this.voice = null;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const load = () => this.pickVoice();
      load();
      window.speechSynthesis.addEventListener?.('voiceschanged', load);
      if (!window.speechSynthesis.addEventListener) {
        window.speechSynthesis.onvoiceschanged = load;
      }
    }
  }

  pickVoice() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const voices = window.speechSynthesis.getVoices();
    if (!voices.length) return;
    this.voice =
      voices.find((v) => /pt[-_]BR/i.test(v.lang) && /natural|neural|google|luciana|francisca|antônio|antonio/i.test(v.name)) ||
      voices.find((v) => /pt[-_]BR/i.test(v.lang)) ||
      voices.find((v) => /^pt([-_]|$)/i.test(v.lang)) ||
      null;
  }

  async unlock() {
    if (this.unlocked) {
      if (this.ctx?.state === 'suspended') {
        try { await this.ctx.resume(); } catch { /* ignore */ }
      }
      return;
    }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) {
        this.ctx = this.ctx || new Ctx();
        if (this.ctx.state === 'suspended') await this.ctx.resume();
      }
    } catch {
      this.ctx = null;
    }
    try {
      if ('speechSynthesis' in window) {
        this.pickVoice();
        window.speechSynthesis.getVoices();
      }
    } catch { /* ignore */ }
    this.unlocked = true;
  }

  beep({ freq = 880, duration = 0.16, gain = 0.16, type = 'sine', delay = 0 } = {}) {
    if (!this.ctx) return;
    try {
      const start = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const amp = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      amp.gain.setValueAtTime(0.0001, start);
      amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), start + 0.015);
      amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(amp).connect(this.ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.03);
    } catch { /* ignore */ }
  }

  chime(kind = 'alert', volume = 1) {
    const g = Math.max(0.02, Math.min(1, volume)) * 0.2;
    if (kind === 'city') {
      this.beep({ freq: 660, duration: 0.16, gain: g, delay: 0 });
      this.beep({ freq: 990, duration: 0.22, gain: g, delay: 0.18 });
    } else if (kind === 'reminder') {
      this.beep({ freq: 740, duration: 0.14, gain: g, delay: 0 });
      this.beep({ freq: 740, duration: 0.14, gain: g, delay: 0.22 });
      this.beep({ freq: 880, duration: 0.2, gain: g, delay: 0.44 });
    } else if (kind === 'finish') {
      this.beep({ freq: 523, duration: 0.18, gain: g, delay: 0 });
      this.beep({ freq: 784, duration: 0.3, gain: g, delay: 0.2 });
    } else {
      this.beep({ freq: 980, duration: 0.14, gain: g, delay: 0 });
      this.beep({ freq: 780, duration: 0.16, gain: g, delay: 0.18 });
    }
  }

  // Clique curto e suave para feedback de toque (só toca com o áudio já liberado).
  tap() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    this.beep({ freq: 1320, duration: 0.04, gain: 0.045, type: 'triangle' });
  }

  speak(text, { volume = 1, rate = 1.05, interrupt = false, onstart = null, onend = null } = {}) {
    if (!text || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      if (interrupt) {
        this.token += 1;
        window.speechSynthesis.cancel();
        clearTimeout(this.currentTimer);
        this.currentTimer = null;
        this.queue = [];
        this.speaking = false;
      }
      this.queue.push({
        text,
        volume: Math.max(0.05, Math.min(1, volume)),
        rate,
        onstart,
        onend,
      });
      this.next();
    } catch { /* ignore */ }
  }

  next() {
    if (this.speaking || !this.queue.length) return;
    let synth;
    try { synth = window.speechSynthesis; } catch { return; }
    if (!synth) return;
    const item = this.queue.shift();
    const token = ++this.token;
    const utter = new SpeechSynthesisUtterance(item.text);
    utter.lang = 'pt-BR';
    utter.rate = item.rate;
    utter.volume = item.volume;
    utter.pitch = 1;
    if (this.voice) utter.voice = this.voice;
    let timer = null;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      if (timer) clearTimeout(timer);
      if (this.currentTimer === timer) this.currentTimer = null;
      if (token !== this.token) return;
      this.speaking = false;
      try { item.onend?.(); } catch { /* ignore */ }
      this.next();
    };
    utter.onstart = () => {
      if (token !== this.token) return;
      try { item.onstart?.(); } catch { /* ignore */ }
    };
    utter.onend = finish;
    utter.onerror = finish;
    this.speaking = true;
    try {
      synth.speak(utter);
    } catch {
      finish();
      return;
    }
    const guardMs = Math.min(45000, Math.max(9000, item.text.length * 130));
    timer = setTimeout(finish, guardMs);
    this.currentTimer = timer;
  }

  stopSpeech() {
    this.token += 1;
    try {
      window.speechSynthesis?.cancel();
    } catch { /* ignore */ }
    clearTimeout(this.currentTimer);
    this.currentTimer = null;
    this.queue = [];
    this.speaking = false;
  }
}
