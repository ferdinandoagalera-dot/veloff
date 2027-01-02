import { haversine } from './util.js';

// Acima disso (m/s) o salto é erro do GPS, não deslocamento.
const MAX_STEP_MS = 90;
// Parado, o GPS "passeia" alguns metros: abaixo desta velocidade nada é somado.
const STILL_KMH = 1;

// Hodômetro por âncora: soma a distância desde a última posição CONTADA, e não desde a última recebida.
// Assim um trecho lento, um túnel ou uma travada da tela não some: entra inteiro na próxima posição boa.
// Devolve { addM, anchor }; guarde o anchor e passe de volta na próxima leitura.
export function odometerStep(anchor, fix, { kmh = 0, maxAccuracy = 60, minKmh = STILL_KMH } = {}) {
  if (!(fix.acc <= maxAccuracy)) return { addM: 0, anchor };
  if (!anchor) return { addM: 0, anchor: fix };
  const dt = (fix.t - anchor.t) / 1000;
  if (dt <= 0) return { addM: 0, anchor };
  const d = haversine(anchor, fix);
  if (d / dt > MAX_STEP_MS) return { addM: 0, anchor: fix };
  if (kmh < minKmh || d < Math.max(2, fix.acc * 0.25)) return { addM: 0, anchor };
  return { addM: d, anchor: fix };
}
