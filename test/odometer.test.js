import test from 'node:test';
import assert from 'node:assert/strict';
import { odometerStep } from '../js/odometer.js';

const M_PER_DEG = 111_195;

// Percorre uma linha reta; cada leitura é { s: segundos, m: metros desde o início, acc, kmh }.
function drive(readings) {
  let anchor = null;
  let total = 0;
  for (const { s, m, acc = 5, kmh = 50 } of readings) {
    const step = odometerStep(anchor, { t: s * 1000, lat: m / M_PER_DEG, lon: 0, acc }, { kmh });
    anchor = step.anchor;
    total += step.addM;
  }
  return total;
}

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 3, `${actual} ≈ ${expected}`);

test('travada de 20 s a 120 km/h não perde distância', () => {
  near(drive([{ s: 0, m: 0 }, { s: 1, m: 33 }, { s: 21, m: 700 }, { s: 22, m: 733 }]), 733);
});

test('intervalo maior que 30 s (túnel, segundo plano) entra na conta', () => {
  near(drive([{ s: 0, m: 0 }, { s: 90, m: 1500 }]), 1500);
});

test('trânsito lento com GPS impreciso soma tudo', () => {
  const readings = Array.from({ length: 101 }, (_, s) => ({ s, m: s * 1.5, acc: 30, kmh: 5.4 }));
  const total = drive(readings);
  assert.ok(total > 140 && total <= 151, String(total));
});

test('parado, a oscilação do GPS não soma', () => {
  const readings = Array.from({ length: 300 }, (_, s) => ({ s, m: (s % 7) - 3, kmh: 0 }));
  assert.equal(drive(readings), 0);
});

test('salto impossível do GPS é descartado', () => {
  near(drive([{ s: 0, m: 0 }, { s: 1, m: 5000 }, { s: 2, m: 20 }, { s: 3, m: 40 }]), 20);
});

test('leitura imprecisa não move a âncora', () => {
  near(drive([{ s: 0, m: 0 }, { s: 1, m: 400, acc: 200 }, { s: 2, m: 30 }]), 30);
});
