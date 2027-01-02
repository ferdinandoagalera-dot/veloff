import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MOVE_KMH, STOP_TOLERANCE_MS, initStages, ensureStages, applyStageFix, checkStageTimer,
  decideStage, pauseStages, resumeStages, finishStages, markBackground, updateBackgroundSnapshot,
  reconcileBackground, stageSummary, stopCountdownInfo, openStopOf,
} from '../js/stages.js';

const T0 = 1_700_000_000_000;
const fix = (t, kmh, lat = 0, lon = 0) => ({ t, kmh, lat, lon, acc: 5 });

function newTrip() {
  const trip = { id: 'sim', distanceM: 0, status: 'active' };
  initStages(trip, T0);
  return trip;
}

function runMove(trip, from, to, kmh = 10, stepMs = 1000) {
  const actions = [];
  for (let t = from; t <= to; t += stepMs) {
    trip.distanceM += (kmh / 3.6) * (stepMs / 1000);
    actions.push(...applyStageFix(trip, t, fix(t, kmh)));
  }
  return actions;
}

function runStop(trip, from, to, stepMs = 1000) {
  const actions = [];
  for (let t = from; t <= to; t += stepMs) {
    actions.push(...applyStageFix(trip, t, fix(t, 0)));
  }
  return actions;
}

test('cenário 1: parada curta de 20 s no semáforo continua na mesma etapa', () => {
  const trip = newTrip();
  runMove(trip, T0, T0 + 60_000);
  assert.equal(trip.stages.length, 1);
  assert.equal(trip.stageState, 'moving');

  const stopActions = runStop(trip, T0 + 60_000, T0 + 80_000);
  assert.equal(stopActions.some((a) => a.type === 'prompt_decision'), false);
  assert.equal(trip.stageState, 'briefStop');
  const info = stopCountdownInfo(trip, T0 + 67_000);
  assert.equal(info.remainingMs, 23_000);

  runMove(trip, T0 + 80_000, T0 + 81_000);
  assert.equal(trip.stageState, 'moving');
  assert.equal(trip.stages.length, 1);
  assert.equal(trip.stops.length, 1);
  assert.equal(trip.stops[0].kind, 'micro');
  assert.equal(trip.stops[0].resolution, 'moved');
  assert.equal(trip.stops[0].durationMs, 20_000);
  assert.equal(stageSummary(trip, T0 + 81_000).stoppedMs, 20_000);
});

test('cenário 2: parada de 30 s abre modal uma vez e movimento antes da resposta escolhe Nova etapa', () => {
  const trip = newTrip();
  runMove(trip, T0, T0 + 60_000);
  const actions = runStop(trip, T0 + 60_000, T0 + 94_000);
  const prompts = actions.filter((a) => a.type === 'prompt_decision');
  assert.equal(prompts.length, 1);
  assert.equal(trip.stageState, 'awaitingDecision');
  assert.equal(trip.stages.length, 1);
  assert.equal(trip.stages[0].endedAt, T0 + 60_000);
  assert.equal(trip.stops[0].kind, 'long');
  assert.equal(prompts[0].stop.promptedAt, T0 + 60_000 + STOP_TOLERANCE_MS);

  const moveActions = [];
  for (let t = T0 + 95_000; t <= T0 + 96_000; t += 1000) {
    moveActions.push(...applyStageFix(trip, t, fix(t, 10)));
  }
  assert.equal(trip.stageState, 'moving');
  assert.equal(trip.stages.length, 2);
  assert.equal(trip.stops[0].resolution, 'new_stage');
  assert.equal(trip.stops[0].endedAt, T0 + 95_000);
  assert.equal(moveActions.some((a) => a.type === 'decision_auto'), true);
});

test('cenário 3: escolher Nova etapa parado fecha a parada só quando voltar a andar', () => {
  const trip = newTrip();
  runMove(trip, T0, T0 + 60_000);
  runStop(trip, T0 + 60_000, T0 + 91_000);
  assert.equal(trip.stageState, 'awaitingDecision');
  const decision = decideStage(trip, 'new_stage', T0 + 92_000);
  assert.equal(decision[0].type, 'decision_new_stage');
  assert.equal(trip.stageState, 'awaitingMovement');
  assert.equal(openStopOf(trip).resolution, 'new_stage');

  // Continua parado: não deve pedir decisão de novo.
  const quiet = runStop(trip, T0 + 93_000, T0 + 120_000);
  assert.equal(quiet.some((a) => a.type === 'prompt_decision'), false);
  assert.equal(trip.stageState, 'awaitingMovement');

  runMove(trip, T0 + 121_000, T0 + 122_000);
  assert.equal(trip.stageState, 'moving');
  assert.equal(trip.stages.length, 2);
  assert.equal(trip.stops.length, 1);
  assert.equal(trip.stops[0].endedAt, T0 + 121_000);
});

test('cenário 4: Pausar guarda tempo pausado e retomar volta aguardando movimento', () => {
  const trip = newTrip();
  runMove(trip, T0, T0 + 60_000);
  runStop(trip, T0 + 60_000, T0 + 91_000);
  decideStage(trip, 'pause', T0 + 92_000);
  assert.equal(trip.stageState, 'paused');
  assert.equal(trip.stops[0].resolution, 'paused');
  assert.equal(trip.stops[0].durationMs, 32_000);

  resumeStages(trip, T0 + 92_000 + 2 * 3600_000);
  assert.equal(trip.stageState, 'awaitingMovement');
  assert.equal(stageSummary(trip, T0 + 92_000 + 2 * 3600_000).pausedMs, 2 * 3600_000);

  runMove(trip, T0 + 92_000 + 2 * 3600_000 + 1000, T0 + 92_000 + 2 * 3600_000 + 2000);
  assert.equal(trip.stages.length, 2);
  assert.equal(trip.stageState, 'moving');
});

test('cenário 5: Encerrar fecha parada e trajeto', () => {
  const trip = newTrip();
  runMove(trip, T0, T0 + 60_000);
  runStop(trip, T0 + 60_000, T0 + 91_000);
  const actions = decideStage(trip, 'finish', T0 + 92_000);
  assert.equal(trip.stageState, 'finished');
  assert.equal(trip.stops[0].resolution, 'finished');
  assert.equal(trip.stops[0].endedAt, T0 + 92_000);
  assert.equal(actions[0].type, 'stop_ended');
});

test('cenário 6: WhatsApp 4 min com carro andando mantém etapa e registra lacuna', () => {
  const trip = newTrip();
  runMove(trip, T0, T0 + 60_000);
  markBackground(trip, T0 + 60_000, fix(T0 + 60_000, 10, 0, 0));
  const actions = reconcileBackground(trip, T0 + 300_000, fix(T0 + 300_000, 10, 0.02, 0));
  assert.equal(actions.some((a) => a.type === 'gap_detected'), true);
  assert.equal(actions.some((a) => a.type === 'background_moving'), true);
  assert.equal(trip.stageState, 'moving');
  assert.equal(trip.stages.length, 1);
  assert.equal(trip.gaps.length, 1);
  assert.equal(trip.gaps[0].durationMs, 240_000);
  assert.equal(trip.gapMs, 240_000);
});

test('cenário 7: WhatsApp parado: volta andando após 30 s escolhe nova etapa; volta parado abre decisão', () => {
  const a = newTrip();
  runMove(a, T0, T0 + 60_000);
  runStop(a, T0 + 60_000, T0 + 62_000);
  assert.equal(a.stageState, 'briefStop');
  markBackground(a, T0 + 62_000, fix(T0 + 62_000, 0));
  const actions = reconcileBackground(a, T0 + 120_000, fix(T0 + 120_000, 10, 0.01, 0));
  assert.equal(actions.some((x) => x.type === 'decision_auto'), true);
  assert.equal(a.stageState, 'moving');
  assert.equal(a.stages.length, 2);
  assert.equal(a.stops[0].resolution, 'new_stage');

  const b = newTrip();
  runMove(b, T0, T0 + 60_000);
  runStop(b, T0 + 60_000, T0 + 62_000);
  markBackground(b, T0 + 62_000, fix(T0 + 62_000, 0));
  const actionsB = reconcileBackground(b, T0 + 120_000, fix(T0 + 120_000, 0));
  assert.equal(b.stageState, 'awaitingDecision');
  assert.equal(actionsB.some((x) => x.type === 'prompt_decision'), true);
});

test('cenário 8: saiu andando e voltou parado no mesmo lugar -> parada longa e decisão', () => {
  const trip = newTrip();
  runMove(trip, T0, T0 + 60_000);
  markBackground(trip, T0 + 60_000, fix(T0 + 60_000, 10, 0, 0));
  const actions = reconcileBackground(trip, T0 + 180_000, fix(T0 + 180_000, 0, 0, 0));
  assert.equal(trip.stageState, 'awaitingDecision');
  assert.equal(trip.stages[0].endedAt, T0 + 60_000);
  assert.equal(trip.stops[0].startedAt, T0 + 60_000);
  assert.equal(actions.some((x) => x.type === 'prompt_decision'), true);
});

test('cenário 9: inicia SEM DESTINO e fica 5 min parado -> não pede decisão antes de andar', () => {
  const trip = newTrip();
  const actions = runStop(trip, T0, T0 + 300_000);
  assert.equal(trip.stageState, 'awaitingMovement');
  assert.equal(trip.stages.length, 0);
  assert.equal(trip.stops.length, 0);
  assert.equal(actions.some((a) => a.type === 'prompt_decision'), false);
});

test('cenário 10: várias micro-paradas na mesma etapa', () => {
  const trip = newTrip();
  runMove(trip, T0, T0 + 30_000);
  let t = T0 + 30_000;
  for (let i = 0; i < 3; i++) {
    runStop(trip, t, t + 15_000);
    t += 16_000;
    runMove(trip, t, t + 1000);
    t += 1000;
  }
  assert.equal(trip.stages.length, 1);
  assert.equal(trip.stops.length, 3);
  assert.equal(trip.stops.every((s) => s.kind === 'micro' && s.resolution === 'moved'), true);
  const s = stageSummary(trip, t);
  assert.equal(s.stoppedMs, 48_000);
});

test('cenário 11: pausa manual durante movimento fecha etapa e retomada abre nova ao andar', () => {
  const trip = newTrip();
  runMove(trip, T0, T0 + 60_000);
  pauseStages(trip, T0 + 61_000);
  assert.equal(trip.stageState, 'paused');
  assert.equal(trip.stages.length, 1);
  assert.equal(trip.stages[0].endedAt, T0 + 61_000);
  resumeStages(trip, T0 + 121_000);
  assert.equal(trip.stageState, 'awaitingMovement');
  runMove(trip, T0 + 122_000, T0 + 123_000);
  assert.equal(trip.stages.length, 2);
});

test('cenário 12: encerrar manualmente durante movimento fecha etapa e para', () => {
  const trip = newTrip();
  runMove(trip, T0, T0 + 60_000);
  const actions = finishStages(trip, T0 + 61_000);
  assert.equal(trip.stageState, 'finished');
  assert.equal(trip.stages[0].endedAt, T0 + 61_000);
  assert.equal(actions.some((a) => a.type === 'stage_ended'), true);
});

test('cenário 13: trajeto salvo e restaurado mantém etapas, paradas e estado', () => {
  const trip = newTrip();
  runMove(trip, T0, T0 + 30_000);
  runStop(trip, T0 + 30_000, T0 + 32_000);
  const restored = JSON.parse(JSON.stringify(trip));
  ensureStages(restored);
  assert.equal(restored.stageState, 'briefStop');
  assert.equal(restored.stages.length, 1);
  assert.equal(restored.stops.length, 1);
  const actions = checkStageTimer(restored, T0 + 61_000);
  assert.equal(restored.stageState, 'awaitingDecision');
  assert.equal(actions.some((a) => a.type === 'prompt_decision'), true);
});

test('cenário 14: movimento durante segundo plano dentro da tolerância continua a mesma etapa', () => {
  const trip = newTrip();
  runMove(trip, T0, T0 + 60_000);
  runStop(trip, T0 + 60_000, T0 + 62_000);
  assert.equal(trip.stageState, 'briefStop');
  markBackground(trip, T0 + 62_000, fix(T0 + 62_000, 0));
  const actions = reconcileBackground(trip, T0 + 75_000, fix(T0 + 75_000, 10, 0.01, 0));
  assert.equal(trip.stageState, 'moving');
  assert.equal(trip.stages.length, 1);
  assert.equal(trip.stops[0].resolution, 'moved');
  assert.equal(actions.some((a) => a.type === 'resumed_same_stage'), true);
});

test('cenário 15: atualização de snapshot em segundo plano usa último fix conhecido', () => {
  const trip = newTrip();
  runMove(trip, T0, T0 + 60_000);
  markBackground(trip, T0 + 60_000, fix(T0 + 60_000, 10, 0, 0));
  updateBackgroundSnapshot(trip, fix(T0 + 80_000, 10, 0.005, 0));
  assert.equal(trip.background.lastFix.lat, 0.005);
  const actions = reconcileBackground(trip, T0 + 90_000, fix(T0 + 90_000, 10, 0.01, 0));
  assert.equal(actions.some((a) => a.type === 'gap_detected'), true);
});

test('cenário 16: agrupamento do relatório coloca paradas dentro dos trechos sem duplicar', async () => {
  const { stageStopGroups } = await import('../js/stages.js');
  const trip = newTrip();
  runMove(trip, T0, T0 + 30_000);
  runStop(trip, T0 + 30_000, T0 + 45_000);
  runMove(trip, T0 + 45_000, T0 + 46_000);
  runMove(trip, T0 + 46_000, T0 + 70_000);
  runStop(trip, T0 + 70_000, T0 + 101_000);
  decideStage(trip, 'new_stage', T0 + 102_000);
  runMove(trip, T0 + 103_000, T0 + 104_000);
  const g = stageStopGroups(trip);
  assert.equal(g.stages.length, 2);
  assert.equal(g.stops.length, 2);
  assert.equal(g.groups.get(g.stages[0].id).length, 2);
  assert.equal(g.groups.get(g.stages[0].id)[0].kind, 'micro');
  assert.equal(g.groups.get(g.stages[0].id)[1].kind, 'long');
  assert.equal(g.groups.get(g.stages[1].id).length, 0);
  assert.equal(g.loose.length, 0);
  const ids = [...g.groups.values()].flat().map((s) => s.id);
  assert.equal(new Set(ids).size, g.stops.length);
});

const degPerMeter = 1 / 111320;
function posFix(t, kmh, meters) {
  return { t, kmh, lat: meters * degPerMeter, lon: 0, acc: 5 };
}
function runCreep(trip, from, ms, kmh = 3, startMeters = 0) {
  const actions = [];
  for (let dt = 0; dt <= ms; dt += 1000) {
    const meters = startMeters + (kmh / 3.6) * (dt / 1000);
    actions.push(...applyStageFix(trip, from + dt, posFix(from + dt, kmh, meters)));
  }
  return actions;
}

test('cenário 17: inicia atrás de ônibus a 3 km/h e abre a primeira etapa por movimento lento', () => {
  const trip = newTrip();
  const actions = runCreep(trip, T0, 15_000, 3);
  assert.equal(trip.stageState, 'moving');
  assert.equal(trip.stages.length, 1);
  assert.equal(trip.stops.length, 0);
  assert.equal(actions.some((a) => a.type === 'stage_started'), true);
  assert.ok(trip.stages[0].startedAt <= T0 + 6_000);
});

test('cenário 18: micro-parada de 20 s seguida de arrasto a 3 km/h não abre decisão', () => {
  const trip = newTrip();
  runMove(trip, T0, T0 + 10_000);
  for (let t = T0 + 11_000; t <= T0 + 31_000; t += 1000) applyStageFix(trip, t, posFix(t, 0, 0));
  assert.equal(trip.stageState, 'briefStop');
  const actions = runCreep(trip, T0 + 32_000, 15_000, 3);
  assert.equal(trip.stageState, 'moving');
  assert.equal(trip.stages.length, 1);
  assert.equal(trip.stops.length, 1);
  assert.equal(trip.stops[0].resolution, 'moved');
  assert.equal(actions.some((a) => a.type === 'prompt_decision'), false);
});

test('cenário 19: veículo começa a se arrastar aos 27 s e evita modal de 30 s', () => {
  const trip = newTrip();
  runMove(trip, T0, T0 + 10_000);
  for (let t = T0 + 11_000; t <= T0 + 38_000; t += 1000) applyStageFix(trip, t, posFix(t, 0, 0));
  const stop = trip.stops[0];
  assert.equal(stop.startedAt, T0 + 11_000);
  applyStageFix(trip, T0 + 39_000, posFix(T0 + 39_000, 3, 0));
  assert.equal(trip.stageState, 'briefStop');
  // Antes/depois dos 30 s nominais o timer não pode abrir modal enquanto o arrasto está em confirmação.
  assert.deepEqual(checkStageTimer(trip, T0 + 41_000), []);
  const actions = runCreep(trip, T0 + 40_000, 5_000, 3, (3 / 3.6) * 1);
  assert.equal(trip.stageState, 'moving');
  assert.equal(actions.some((a) => a.type === 'prompt_decision'), false);
  assert.equal(trip.stops[0].resolution, 'moved');
  assert.equal(trip.stops[0].endedAt, T0 + 39_000);
});

test('cenário 20: parado há mais de 30 s e trânsito começa a andar a 3 km/h fecha modal e abre nova etapa', () => {
  const trip = newTrip();
  runMove(trip, T0, T0 + 10_000);
  for (let t = T0 + 11_000; t <= T0 + 42_000; t += 1000) applyStageFix(trip, t, posFix(t, 0, 0));
  assert.equal(trip.stageState, 'awaitingDecision');
  const actions = runCreep(trip, T0 + 43_000, 10_000, 3);
  assert.equal(trip.stageState, 'moving');
  assert.equal(trip.stages.length, 2);
  assert.equal(trip.stops[0].resolution, 'new_stage');
  assert.equal(actions.some((a) => a.type === 'decision_auto'), true);
  assert.equal(actions.some((a) => a.type === 'stage_started'), true);
});

test('cenário 21: após escolher Nova etapa, arrasto a 3 km/h abre a etapa seguinte', () => {
  const trip = newTrip();
  runMove(trip, T0, T0 + 10_000);
  for (let t = T0 + 11_000; t <= T0 + 42_000; t += 1000) applyStageFix(trip, t, posFix(t, 0, 0));
  decideStage(trip, 'new_stage', T0 + 43_000);
  assert.equal(trip.stageState, 'awaitingMovement');
  runCreep(trip, T0 + 44_000, 10_000, 3);
  assert.equal(trip.stageState, 'moving');
  assert.equal(trip.stages.length, 2);
  assert.equal(trip.stops[0].endedAt, T0 + 44_000);
});

test('cenário 22: ruído de velocidade parado sem deslocamento não abre etapa', () => {
  const trip = newTrip();
  for (let t = T0; t <= T0 + 30_000; t += 1000) {
    applyStageFix(trip, t, { t, kmh: 2, lat: 0, lon: 0, acc: 5 });
  }
  assert.equal(trip.stageState, 'awaitingMovement');
  assert.equal(trip.stages.length, 0);
  assert.equal(trip.stops.length, 0);
});

test('cenário 23: arrasto lento a 2 km/h também é confirmado por deslocamento', () => {
  const trip = newTrip();
  runCreep(trip, T0, 15_000, 2);
  assert.equal(trip.stageState, 'moving');
  assert.equal(trip.stages.length, 1);
  assert.equal(trip.stages[0].startedAt, T0);
});
