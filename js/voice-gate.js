// Detector de fala: deixa passar só os blocos em que alguém parece falar.
// Reconhecer o ruído da estrada o tempo todo gastaria bateria e travaria celulares mais simples.
const OPEN_RATIO = 1.6; // fala = energia acima do ruído de fundo por este fator
const PRE_ROLL = 3; // blocos guardados antes da fala, para não cortar a primeira sílaba
const HANG = 5; // blocos sem fala que encerram a frase
const MIN_LEVEL = 30; // escala int16: abaixo disso é silêncio do microfone

// Diferença entre amostras vizinhas: atenua o ronco grave do motor e dos pneus.
function level(samples) {
  let sum = 0;
  for (let i = 1; i < samples.length; i++) {
    const d = samples[i] - samples[i - 1];
    sum += d * d;
  }
  return Math.sqrt(sum / samples.length);
}

export class VoiceGate {
  constructor() {
    this.floor = null;
    this.reset();
  }

  reset() {
    this.open = false;
    this.quiet = 0;
    this.before = [];
  }

  // Devolve { send: blocos a reconhecer, end: true quando a frase terminou }.
  push(samples) {
    const energy = level(samples);
    if (this.floor === null) this.floor = energy;
    const speech = energy > Math.max(this.floor * OPEN_RATIO, MIN_LEVEL);
    // O fundo desce rápido e sobe devagar: acompanha a estrada sem aprender a voz como ruído.
    this.floor = energy < this.floor ? this.floor * 0.7 + energy * 0.3 : Math.min(energy, Math.max(this.floor, 1) * 1.01);

    if (!this.open) {
      this.before.push(samples);
      if (!speech) {
        if (this.before.length > PRE_ROLL) this.before.shift();
        return { send: [], end: false };
      }
      const send = this.before;
      this.before = [];
      this.open = true;
      this.quiet = 0;
      return { send, end: false };
    }

    this.quiet = speech ? 0 : this.quiet + 1;
    if (this.quiet < HANG) return { send: [samples], end: false };
    this.reset();
    return { send: [samples], end: true };
  }
}
