// Harness de velocidade: trajetos sintéticos (1 Hz) com ruído de GPS, comparando:
//   ingênua  = distância entre leituras / tempo (a abordagem atual de estimativa por diferença)
//   doppler  = coords.speed bruto (fallback para ingênua quando vier nulo)
//   kalman   = js/speedo-core.js
// Uso:  node bench/speedo-bench.mjs            (sem dependências, Node 18+)
// Tudo é determinístico (semente fixa). Trajetos GPX reais: ver loadGpx() no fim do arquivo.

import { createSpeedoCore, distanceM, SPEED_STATE } from '../js/speedo-core.js';

const R = 6371000;
const DEG = Math.PI / 180;
const LAT0 = -23.55;
const LON0 = -46.63;
const T0 = 1_700_000_000_000;
const SIGMA_PER_ACC = 2.146; // accuracy (CEP 68%) = 2,146 σ

/* ---------- gerador determinístico ---------- */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function gauss(r) {
  let u = 0;
  while (u === 0) u = r();
  let v = 0;
  while (v === 0) v = r();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
const toLatLon = (x, y) => ({ lat: LAT0 + y / R / DEG, lon: LON0 + x / (R * Math.cos(LAT0 * DEG)) / DEG });

/* ---------- cenários ---------- */
const URBAN = { posSigma: 12, accBase: 2.146 * 12, dopSigma: 0.8, nullP: 0.2, outlierP: 0.03, outlierMin: 30, outlierMax: 80 };
const OPEN = { posSigma: 2.5, accBase: 2.146 * 2.5, dopSigma: 0.15, nullP: 0.05, outlierP: 0.01, outlierMin: 30, outlierMax: 80 };
const CURVY = { posSigma: 4, accBase: 2.146 * 4, dopSigma: 0.3, nullP: 0.1, outlierP: 0.01, outlierMin: 30, outlierMax: 80 };

const SCENARIOS = [
  {
    name: 'rodovia',
    seconds: 600,
    ...OPEN,
    speed: (t) => 28 + 3 * Math.sin(t / 40) + Math.sin(t / 7),
    heading: (t) => 0.3 * Math.sin(t / 120),
  },
  {
    // Cidade: trânsito lento (~18 a 50 km/h), semáforos com parada de 30 s a cada 90 s, curvas.
    name: 'cidade',
    seconds: 900,
    ...URBAN,
    speed: (t) => {
      const p = t % 90;
      if (p >= 60) return 0;
      const ramp = Math.min(1, p / 3, (60 - p) / 3);
      return Math.max(0, (6 + 4 * Math.sin((2 * Math.PI * t) / 25)) * ramp);
    },
    heading: (t) => 0.4 * Math.sin(t / 30),
  },
  {
    name: 'parado',
    seconds: 300,
    ...URBAN,
    speed: () => 0,
    heading: () => 0,
  },
  {
    name: 'curvas',
    seconds: 300,
    ...CURVY,
    speed: () => 17,
    heading: (t) => 0.5 * Math.sin(t / 10),
  },
  {
    name: 'tunel',
    seconds: 400,
    ...CURVY,
    gaps: [[150, 175]],
    speed: () => 17,
    heading: () => 0,
  },
  {
    // Frenagem: 28 m/s até 100 s, depois -6 m/s² até parar.
    name: 'frenagem',
    seconds: 300,
    ...OPEN,
    speed: (t) => (t < 100 ? 28 : Math.max(0, 28 - 6 * (t - 100))),
    heading: () => 0,
  },
];

function simulate(sc, seed) {
  const r = rng(seed);
  const truth = [];
  let x = 0;
  let y = 0;
  for (let s = 0; s <= sc.seconds; s++) {
    const v = sc.speed(s);
    truth.push({ t: s, v, x, y });
    for (let k = 0; k < 10; k++) {
      const h = sc.heading(s + k / 10);
      x += v * Math.cos(h) * 0.1;
      y += v * Math.sin(h) * 0.1;
    }
  }
  const fixes = [];
  const errs = [];
  for (const tr of truth) {
    if (sc.gaps?.some(([a, b]) => tr.t >= a && tr.t < b)) continue;
    let ox = tr.x + sc.posSigma * gauss(r);
    let oy = tr.y + sc.posSigma * gauss(r);
    if (r() < sc.outlierP) {
      const ang = r() * 2 * Math.PI;
      const mag = sc.outlierMin + r() * (sc.outlierMax - sc.outlierMin);
      ox += mag * Math.cos(ang);
      oy += mag * Math.sin(ang);
    }
    errs.push(Math.hypot(ox - tr.x, oy - tr.y));
    const acc = sc.accBase * (0.8 + 0.4 * r());
    const speed = r() < sc.nullP ? null : Math.max(0, tr.v + sc.dopSigma * gauss(r));
    const ll = toLatLon(ox, oy);
    fixes.push({
      t: T0 + tr.t * 1000,
      lat: ll.lat,
      lon: ll.lon,
      accuracy: acc,
      speed,
      speedAccuracy: speed == null ? null : sc.dopSigma,
      truthT: tr.t,
    });
  }
  return { truth, fixes, posErrRms: Math.sqrt(errs.reduce((s, e) => s + e * e, 0) / errs.length) };
}

/* ---------- métodos ---------- */
function runNaive(fixes) {
  let prev = null;
  return fixes.map((f) => {
    let v = 0;
    if (prev) v = distanceM(prev, f) / ((f.t - prev.t) / 1000);
    prev = f;
    return { t: f.truthT, est: v, state: null };
  });
}
function runDoppler(fixes) {
  const naive = runNaive(fixes);
  return fixes.map((f, i) => ({ t: f.truthT, est: f.speed ?? naive[i].est, state: null }));
}
function runKalman(fixes) {
  const core = createSpeedoCore();
  return fixes.map((f) => {
    const o = core.update(f);
    return { t: f.truthT, est: o.speedMs, state: o.state };
  });
}

/* ---------- métricas ---------- */
const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN);
const std = (a) => {
  const m = mean(a);
  return Math.sqrt(mean(a.map((v) => (v - m) ** 2)));
};

function metrics(sc, out) {
  const truthAt = (t) => sc.truth[t].v;
  const e = out.map((o) => Math.abs(o.est - truthAt(o.t)));
  const res = { maeKmh: mean(e) * 3.6 };
  if (sc.name === 'rodovia') {
    const mv = out.filter((o) => truthAt(o.t) >= 5);
    res.relPct = (mv.reduce((s, o) => s + Math.abs(o.est - truthAt(o.t)), 0) / mv.reduce((s, o) => s + truthAt(o.t), 0)) * 100;
  }
  const stopped = out.filter((o) => truthAt(o.t) === 0);
  if (stopped.length) {
    res.ghostMaxKmh = Math.max(...stopped.map((o) => o.est * 3.6));
    res.ghostPct = (stopped.filter((o) => o.est * 3.6 > 3).length / stopped.length) * 100;
  }
  if (sc.name === 'frenagem') {
    const tTrue = sc.truth.find((p) => p.t >= 100 && p.v <= 14).t;
    const hit = out.find((o) => o.t >= 100 && o.est <= 14);
    res.lagS = hit ? hit.t - tTrue : NaN;
  }
  return res;
}

const fmt = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '—');
const METHODS = [
  ['ingênua (dist/tempo)', runNaive],
  ['Doppler bruto', runDoppler],
  ['Kalman (núcleo)', runKalman],
];

console.log('=== Causa: ruído de posição amplificado no cálculo de velocidade ===');
const urban = simulate(SCENARIOS.find((s) => s.name === 'cidade'), 11);
const park = simulate(SCENARIOS.find((s) => s.name === 'parado'), 12);
const naivePark = runNaive(park.fixes).slice(1).map((o) => o.est);
console.log(`Erro RMS de posição em cidade: ${fmt(urban.posErrRms, 1)} m`);
console.log(`Desvio-padrão da velocidade ingênua parada: ${fmt(std(naivePark) * 3.6, 1)} km/h (teórico ≈ √2·σ/Δt = ${fmt((Math.SQRT2 * URBAN.posSigma) * 3.6, 1)} km/h para Δt = 1 s)`);
console.log('');

const results = {};
for (const sc of SCENARIOS) {
  const sim = simulate(sc, 7 + sc.seconds);
  results[sc.name] = {};
  for (const [label, fn] of METHODS) {
    results[sc.name][label] = metrics({ ...sim, name: sc.name }, fn(sim.fixes));
  }
}

const cols = METHODS.map(([l]) => l);
const rows = [
  ['Erro médio absoluto (km/h)', 'maeKmh', 2],
  ['Erro % em rodovia (≥5 m/s)', 'relPct', 2],
  ['Fantasma parado: máximo (km/h)', 'ghostMaxKmh', 1],
  ['Fantasma parado: % do tempo >3 km/h', 'ghostPct', 1],
  ['Atraso na frenagem (s)', 'lagS', 1],
];
for (const sc of SCENARIOS) {
  console.log(`--- ${sc.name} ---`);
  for (const [title, key, d] of rows) {
    const vals = cols.map((c) => results[sc.name][c][key]);
    if (vals.every((v) => v === undefined)) continue;
    console.log(`${title.padEnd(38)}${cols.map((c, i) => fmt(vals[i], d).padStart(22)).join('')}`);
  }
  console.log('');
}

// Estados do núcleo no cenário de semáforo: parado vs movendo com histerese.
{
  const sim = simulate(SCENARIOS.find((s) => s.name === 'cidade'), 7 + 900);
  const raw = runKalman(sim.fixes);
  // Estado 'parado'/'movendo' ignorando 'incerto' (que é um rótulo de precisão, não de movimento).
  let last = SPEED_STATE.STOPPED;
  const out = raw.map((o) => {
    if (o.state !== SPEED_STATE.UNCERTAIN) last = o.state;
    return { ...o, det: last };
  });
  const flips = out.reduce((n, o, i) => (i && o.det !== out[i - 1].det ? n + 1 : n), 0);
  // Trocas com o carro parado (semáforo): o que o usuário sente como "oscilar".
  const flipsAtStop = out.reduce((n, o, i) => (i && o.det !== out[i - 1].det && sim.truth[o.t].v === 0 ? n + 1 : n), 0);
  const stoppedTruth = out.filter((o) => sim.truth[o.t].v === 0);
  const stoppedCorrect = stoppedTruth.filter((o) => o.det === SPEED_STATE.STOPPED).length;
  const uncertainPct = (raw.filter((o) => o.state === SPEED_STATE.UNCERTAIN).length / raw.length) * 100;
  console.log(`Cidade: trocas parado↔movendo = ${flips} no total, ${flipsAtStop} com o carro parado. Parado correto em ${fmt((stoppedCorrect / stoppedTruth.length) * 100, 1)}% dos segundos parados. 'Incerto' em ${fmt(uncertainPct, 1)}% das leituras.`);
  console.log('');
}

// Fusão com acelerômetro: integração de aceleração longitudinal, com e sem viés de 0,05 m/s².
console.log('=== Fusão com DeviceMotion (só integração, sem correção) ===');
{
  const r = rng(99);
  const v = (t) => 28 + 3 * Math.sin(t / 40) + Math.sin(t / 7);
  const a = (t) => (3 / 40) * Math.cos(t / 40) + (1 / 7) * Math.cos(t / 7);
  for (const bias of [0, 0.05]) {
    let est = v(0);
    const dt = 0.1;
    let worst = 0;
    for (let k = 1; k <= 3000; k++) {
      const t = k * dt;
      est += (a(t - dt) + bias + 0.1 * gauss(r)) * dt;
      if (k === 600) var drift60 = est - v(t);
      if (k === 3000) var drift300 = est - v(t);
      worst = Math.max(worst, Math.abs(est - v(t)));
    }
    console.log(`viés ${bias.toFixed(2)} m/s²: deriva em 60 s = ${fmt(drift60, 2)} m/s; em 300 s = ${fmt(drift300, 2)} m/s`);
  }
  console.log('Conclusão: sem estimador de viés, a fusão deriva; por isso não entra no núcleo.');
}
