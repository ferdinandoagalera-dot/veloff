// Núcleo do velocímetro: módulo puro (sem DOM, sem dependências, roda offline).
// Entrada: leituras do GPS. Saída: velocidade filtrada em m/s e estado 'parado' | 'movendo' | 'incerto'.
//
// Modelo: filtro de Kalman linear 2D sobre o estado [x, y, vx, vy] em metros (plano local ENU,
// projeção equirretangular em torno da primeira leitura). Escolhido 2D (posição + velocidade) e não 1D
// sobre a velocidade, porque a posição e a velocidade são medidas juntas e o acoplamento entre elas
// é o que tira o ruído de posição da velocidade. Detalhes e números em bench/speedo-bench.mjs.

export const SPEED_STATE = Object.freeze({ STOPPED: 'parado', MOVING: 'movendo', UNCERTAIN: 'incerto' });

export const DEFAULTS = Object.freeze({
  // Ruído de processo: aceleração máxima plausível de carro (3 m/s² ≈ 0,3 g em arranque/frenagem forte).
  maxAccel: 3,
  // Leituras com precisão pior que isso (m) são descartadas: não servem nem para posição.
  maxFixAcc: 80,
  // Acima disso (m) o estado vira 'incerto' e as transições de parado/movendo ficam congeladas.
  // Sai de 'incerto' só abaixo de uncertainExitAcc: sem essa folga, precisão oscilando em 30 m
  // trocaria o estado a cada leitura.
  uncertainAcc: 30,
  uncertainExitAcc: 25,
  // Portão de inovação da posição: χ² com 2 gl a 99% (9,21). Rejeita posição incompatível (multicaminho).
  gate: 9.21,
  // Sanidade do Doppler (m/s por leitura). Não usa χ²: com P pequeno o χ² rejeitaria a própria
  // frenagem e o filtro ficaria atrasado. 8 m/s por leitura cobre frenagem de até ~8 m/s².
  dopplerJump: 8,
  // Doppler abaixo disso (m/s) vira pseudo-medição de velocidade zero (ZUPT). Evita velocidade fantasma.
  zeroSpeed: 0.6,
  // Histerese: parar exige velocidade abaixo de stopSpeed por stopCount leituras seguidas;
  // voltar a andar exige acima de goSpeed por goCount leituras. Zona entre os dois limiares não muda o estado.
  stopSpeed: 1.0,
  goSpeed: 2.5,
  stopCount: 3,
  goCount: 2,
  // Sem leitura por mais que isso (s) o filtro reinicia a posição (túnel longo, perda de sinal).
  resetGapS: 10,
});

const R_EARTH = 6371000;
const DEG = Math.PI / 180;
// GPS "accuracy" é o raio de 68% (CEP). Para uma gaussiana 2D com σ por eixo, esse raio vale 2,146·σ.
const SIGMA_PER_ACCURACY = 1 / 2.146;

// Distância em metros entre dois pontos {lat, lon} (haversine). Usada pelo baseline e pela demo.
export function distanceM(a, b) {
  const dLat = (b.lat - a.lat) * DEG;
  const dLon = (b.lon - a.lon) * DEG;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * DEG) * Math.cos(b.lat * DEG) * Math.sin(dLon / 2) ** 2;
  return 2 * R_EARTH * Math.asin(Math.min(1, Math.sqrt(h)));
}

/* ---- álgebra linear mínima (matrizes pequenas, arrays de arrays) ---- */
const eye = (n) => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
const zeros = (r, c) => Array.from({ length: r }, () => new Array(c).fill(0));
function mul(A, B) {
  const C = zeros(A.length, B[0].length);
  for (let i = 0; i < A.length; i++) {
    for (let k = 0; k < B.length; k++) {
      const a = A[i][k];
      if (a === 0) continue;
      for (let j = 0; j < B[0].length; j++) C[i][j] += a * B[k][j];
    }
  }
  return C;
}
const tr = (A) => A[0].map((_, j) => A.map((row) => row[j]));
const addM = (A, B) => A.map((row, i) => row.map((v, j) => v + B[i][j]));
const scaleM = (A, s) => A.map((row) => row.map((v) => v * s));
// Inversa de matriz 1×1 ou 2×2 (S da inovação).
function inv(S) {
  if (S.length === 1) return [[1 / S[0][0]]];
  const [[a, b], [c, d]] = S;
  const det = a * d - b * c;
  return [[d / det, -b / det], [-c / det, a / det]];
}

/**
 * Cria um filtro de velocidade independente (um por trajeto).
 * update(fix) recebe { lat, lon, accuracy (m), speed (m/s ou null), speedAccuracy (m/s ou null), t (ms) }.
 */
export function createSpeedoCore(options = {}) {
  const o = { ...DEFAULTS, ...options };
  let origin = null;
  let x = null; // [px, py, vx, vy]
  let P = null; // covariância 4×4
  let lastT = null;
  let rejectRun = 0;
  let state = SPEED_STATE.STOPPED; // começa parado: precisa de evidência para andar
  let stopRun = 0;
  let goRun = 0;
  let stopAnchor = [0, 0]; // onde o carro parou (m, plano local)
  let uncertain = false;   // precisão ruim (histerese de uncertainAcc / uncertainExitAcc)
  let lastOut = { speedMs: 0, speedKmh: 0, state: SPEED_STATE.STOPPED, accuracy: null, usedDoppler: false, rejected: false };

  function project(fix) {
    if (!origin) origin = { lat: fix.lat, lon: fix.lon, cosLat: Math.cos(fix.lat * DEG) };
    return [
      (fix.lon - origin.lon) * DEG * R_EARTH * origin.cosLat,
      (fix.lat - origin.lat) * DEG * R_EARTH,
    ];
  }

  function initAt(pos, accuracy) {
    const sp = accuracy * SIGMA_PER_ACCURACY;
    x = [pos[0], pos[1], 0, 0];
    // Velocidade desconhecida no início: σ = 10 m/s. Posição com a precisão reportada.
    P = [
      [sp * sp, 0, 0, 0],
      [0, sp * sp, 0, 0],
      [0, 0, 100, 0],
      [0, 0, 0, 100],
    ];
  }

  function predict(dt) {
    if (dt <= 0) return;
    const F = eye(4);
    F[0][2] = dt;
    F[1][3] = dt;
    const q = o.maxAccel * o.maxAccel;
    // Ruído de processo de aceleração constante por eixo (white-noise acceleration).
    const Q = zeros(4, 4);
    for (const [p, v] of [[0, 2], [1, 3]]) {
      Q[p][p] += (q * dt ** 4) / 4;
      Q[p][v] += (q * dt ** 3) / 2;
      Q[v][p] += (q * dt ** 3) / 2;
      Q[v][v] += q * dt * dt;
    }
    P = addM(mul(mul(F, P), tr(F)), Q);
    x = [x[0] + dt * x[2], x[1] + dt * x[3], x[2], x[3]];
  }

  // Correção de Kalman com a forma de Joseph (P continua simétrica e positiva).
  // gateFn(y, S) decide se a medição entra; por padrão, χ² com o limite de o.gate.
  function correct(z, hx, H, R, accept) {
    const y = z.map((v, i) => v - hx[i]);
    const Ht = tr(H);
    const S = addM(mul(mul(H, P), Ht), R);
    const Si = inv(S);
    if (accept) {
      if (!accept(y)) return false;
    } else {
      let d2 = 0;
      for (let i = 0; i < y.length; i++) for (let j = 0; j < y.length; j++) d2 += y[i] * Si[i][j] * y[j];
      if (d2 > o.gate) return false;
    }
    const K = mul(mul(P, Ht), Si);
    const dx = mul(K, y.map((v) => [v]));
    x = x.map((v, i) => v + dx[i][0]);
    const IKH = addM(eye(4), scaleM(mul(K, H), -1));
    P = addM(mul(mul(IKH, P), tr(IKH)), mul(mul(K, R), tr(K)));
    return true;
  }

  function speedStep(fix) {
    if (fix.speed == null || !Number.isFinite(fix.speed) || fix.speed < 0) return false;
    const sd = Number.isFinite(fix.speedAccuracy) ? Math.max(fix.speedAccuracy, 0.2) : 0.3 + 0.08 * fix.speed;
    const vmag = Math.hypot(x[2], x[3]);
    // Limiar de zero acompanha o ruído do Doppler: com σ = 0,8 m/s (cidade), 0,6 m/s deixaria metade
    // das leituras paradas de fora, e o ruído de posição entraria na velocidade.
    if (fix.speed < Math.max(o.zeroSpeed, 1.5 * sd)) {
      // Doppler diz "parado": vetor de velocidade zero como medição (ZUPT). Não depende de direção.
      const H = [[0, 0, 1, 0], [0, 0, 0, 1]];
      const R = [[Math.max(sd, 0.2) ** 2, 0], [0, Math.max(sd, 0.2) ** 2]];
      return correct([0, 0], [x[2], x[3]], H, R, (y) => Math.hypot(y[0], y[1]) <= o.dopplerJump);
    }
    if (vmag > 0.5) {
      // Doppler dá só o módulo; a direção vem do próprio filtro (projeção da velocidade).
      const H = [[0, 0, x[2] / vmag, x[3] / vmag]];
      return correct([fix.speed], [vmag], H, [[sd * sd]], (y) => Math.abs(y[0]) <= o.dopplerJump);
    }
    return false;
  }

  // Histerese do estado. Sair de 'parado' exige evidência: Doppler acima de goSpeed, ou deslocamento
  // real desde o ponto em que parou (acima de 3× a precisão e no mínimo 10 m). Sem a segunda regra,
  // o ruído de posição (sem Doppler, 20% das leituras urbanas) faria o estado voltar a 'movendo' no semáforo.
  function classify(speedMs, accurate, fix, pos) {
    if (!accurate) return state;
    if (state === SPEED_STATE.STOPPED) {
      const dopplerGo = fix.speed != null && fix.speed > o.goSpeed;
      const moved = Math.hypot(pos[0] - stopAnchor[0], pos[1] - stopAnchor[1]) > Math.max(3 * fix.accuracy, 10);
      goRun = dopplerGo || moved ? goRun + 1 : 0;
      if (goRun >= o.goCount) { state = SPEED_STATE.MOVING; goRun = 0; }
    } else {
      stopRun = speedMs < o.stopSpeed ? stopRun + 1 : 0;
      if (stopRun >= o.stopCount) {
        state = SPEED_STATE.STOPPED;
        stopRun = 0;
        stopAnchor = [pos[0], pos[1]];
      }
    }
    return state;
  }

  return {
    update(fix) {
      if (!Number.isFinite(fix.lat) || !Number.isFinite(fix.lon) || !Number.isFinite(fix.t)) return lastOut;
      if (!Number.isFinite(fix.accuracy)) fix = { ...fix, accuracy: 999 };
      if (fix.accuracy > o.maxFixAcc) {
        lastOut = { ...lastOut, state: SPEED_STATE.UNCERTAIN, accuracy: fix.accuracy, rejected: true };
        return lastOut;
      }
      if (lastT != null && fix.t <= lastT) return lastOut; // leitura repetida ou fora de ordem

      const pos = project(fix);
      const gap = lastT == null ? Infinity : (fix.t - lastT) / 1000;
      let usedDoppler = false;
      if (!P || gap > o.resetGapS) {
        initAt(pos, fix.accuracy);
        rejectRun = 0;
      } else {
        predict(gap);
        // Doppler primeiro: é a medida mais precisa de velocidade. Assim a posição (ruidosa) só ajusta
        // o que o Doppler não cobre e não empurra a velocidade para cima na frenagem.
        usedDoppler = speedStep(fix);
        const sp = fix.accuracy * SIGMA_PER_ACCURACY;
        const R = [[sp * sp, 0], [0, sp * sp]];
        const H = [[1, 0, 0, 0], [0, 1, 0, 0]];
        if (correct(pos, [x[0], x[1]], H, R)) {
          rejectRun = 0;
        } else if (++rejectRun >= 4) {
          // Quatro rejeições seguidas: o filtro divergiu (ex.: saiu do túnel longe). Reinicia no fix atual.
          initAt(pos, fix.accuracy);
          rejectRun = 0;
        }
      }
      lastT = fix.t;
      if (!usedDoppler && P && gap > o.resetGapS) usedDoppler = false;
      const s = Math.hypot(x[2], x[3]);
      if (fix.accuracy > o.uncertainAcc) uncertain = true;
      else if (fix.accuracy <= o.uncertainExitAcc) uncertain = false;
      const st = classify(s, !uncertain, fix, pos);
      const speedMs = st === SPEED_STATE.STOPPED ? 0 : s;
      lastOut = {
        speedMs,
        speedKmh: speedMs * 3.6,
        state: uncertain ? SPEED_STATE.UNCERTAIN : st,
        accuracy: fix.accuracy,
        usedDoppler,
        rejected: false,
      };
      return lastOut;
    },
    reset() {
      origin = null; x = null; P = null; lastT = null; rejectRun = 0; uncertain = false;
      state = SPEED_STATE.STOPPED; stopRun = 0; goRun = 0;
      lastOut = { speedMs: 0, speedKmh: 0, state: SPEED_STATE.STOPPED, accuracy: null, usedDoppler: false, rejected: false };
    },
  };
}
