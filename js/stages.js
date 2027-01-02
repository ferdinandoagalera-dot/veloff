import { haversine } from './util.js';

export const MOVE_KMH = 4;
export const STOP_KMH = 1;
export const SLOW_KMH = 1.1;
export const STOP_TOLERANCE_MS = 30000;
export const MOVE_CONFIRM_MS = 1000;
export const STOP_CONFIRM_MS = 1500;
export const SLOW_CONFIRM_MS = 5000;
export const SLOW_MIN_DISPLACEMENT_M = 4;
export const SLOW_CANDIDATE_MAX_MS = 15000;
export const GAP_MIN_MS = 5000;

export const STAGE_STATES = [
  'awaitingMovement', 'moving', 'briefStop', 'awaitingDecision', 'paused', 'finished',
];

function num(v, fallback = 0) {
  return Number.isFinite(v) ? v : fallback;
}

export function ensureStages(trip) {
  if (!Array.isArray(trip.stages)) trip.stages = [];
  if (!Array.isArray(trip.stops)) trip.stops = [];
  if (!Array.isArray(trip.gaps)) trip.gaps = [];
  if (!STAGE_STATES.includes(trip.stageState)) {
    trip.stageState = trip.status === 'finished'
      ? 'finished'
      : trip.status === 'paused' ? 'paused' : 'awaitingMovement';
  }
  if (!Number.isFinite(trip.stageSeq)) trip.stageSeq = trip.stages.length;
  if (!Number.isFinite(trip.stopSeq)) trip.stopSeq = trip.stops.length;
  if (!Number.isFinite(trip.pausedMs)) trip.pausedMs = 0;
  if (!Number.isFinite(trip.gapMs)) trip.gapMs = 0;
  return trip;
}

export function initStages(trip, now) {
  trip.stages = [];
  trip.stops = [];
  trip.gaps = [];
  trip.stageState = 'awaitingMovement';
  trip.stageSeq = 0;
  trip.stopSeq = 0;
  trip.currentStageId = null;
  trip.currentStopId = null;
  trip.moveCandidateAt = null;
  trip.stopCandidateAt = null;
  trip.slowCandidateAt = null;
  trip.slowCandidateFix = null;
  trip.pausedAt = 0;
  trip.pausedMs = 0;
  trip.gapMs = 0;
  trip.background = null;
  return trip;
}

function currentStage(trip) {
  return (trip.stages || []).find((s) => s.id === trip.currentStageId && !s.endedAt) || null;
}

export function openStopOf(trip) {
  return (trip.stops || []).find((s) => !s.endedAt) || null;
}

function fixPoint(fix) {
  if (!fix || !Number.isFinite(fix.lat) || !Number.isFinite(fix.lon)) return null;
  return { lat: fix.lat, lon: fix.lon, acc: Number.isFinite(fix.acc) ? fix.acc : null };
}

function openStage(trip, at, fix, kmh = 0) {
  ensureStages(trip);
  trip.stageSeq = (trip.stageSeq || 0) + 1;
  const stage = {
    id: `${trip.id || 'trip'}-s${trip.stageSeq}`,
    index: trip.stageSeq,
    startedAt: at,
    endedAt: null,
    durationMs: 0,
    distanceStartM: num(trip.distanceM, 0),
    distanceM: 0,
    startLat: Number.isFinite(fix?.lat) ? fix.lat : null,
    startLon: Number.isFinite(fix?.lon) ? fix.lon : null,
    endLat: null,
    endLon: null,
    maxSpeedKmh: num(kmh, 0),
    stopIds: [],
  };
  trip.stages.push(stage);
  trip.currentStageId = stage.id;
  trip.stageState = 'moving';
  const pending = (trip.stops || []).find((s) => !s.endedAt);
  if (pending) {
    pending.stageAfter = stage.id;
    if (!pending.resolution) pending.resolution = 'new_stage';
  }
  return stage;
}

function closeStage(trip, at, fix) {
  const stage = currentStage(trip);
  if (!stage) return null;
  stage.endedAt = at;
  stage.durationMs = Math.max(0, at - stage.startedAt);
  if (Number.isFinite(fix?.lat) && Number.isFinite(fix?.lon)) {
    stage.endLat = fix.lat;
    stage.endLon = fix.lon;
  }
  stage.distanceM = Math.max(0, num(trip.distanceM, 0) - num(stage.distanceStartM, 0));
  trip.currentStageId = null;
  return stage;
}

function openStop(trip, at, fix, kind = 'micro') {
  ensureStages(trip);
  trip.stopSeq = (trip.stopSeq || 0) + 1;
  const stage = currentStage(trip);
  const p = fixPoint(fix);
  const stop = {
    id: `${trip.id || 'trip'}-p${trip.stopSeq}`,
    index: trip.stopSeq,
    startedAt: at,
    endedAt: null,
    durationMs: 0,
    lat: p?.lat ?? null,
    lon: p?.lon ?? null,
    accuracy: p?.acc ?? null,
    kind,
    stageBefore: stage?.id || null,
    stageAfter: null,
    resolution: null,
    promptedAt: null,
  };
  trip.stops.push(stop);
  trip.currentStopId = stop.id;
  if (stage) stage.stopIds.push(stop.id);
  return stop;
}

function closeStop(trip, at, resolution) {
  const stop = openStopOf(trip);
  if (!stop) return null;
  stop.endedAt = at;
  stop.durationMs = Math.max(0, at - stop.startedAt);
  stop.resolution = resolution || stop.resolution || null;
  if (trip.currentStopId === stop.id) trip.currentStopId = null;
  return stop;
}

function clearCandidates(trip) {
  trip.moveCandidateAt = null;
  trip.moveCandidateFix = null;
  trip.stopCandidateAt = null;
  trip.stopCandidateFix = null;
  trip.slowCandidateAt = null;
  trip.slowCandidateFix = null;
}

function updateSlowCandidate(trip, now, fix, kmh) {
  if (kmh < SLOW_KMH || kmh > MOVE_KMH) {
    trip.slowCandidateAt = null;
    trip.slowCandidateFix = null;
    return null;
  }
  if (trip.slowCandidateAt == null) {
    trip.slowCandidateAt = now;
    trip.slowCandidateFix = fix;
    return null;
  }
  let elapsed = now - trip.slowCandidateAt;
  if (elapsed > SLOW_CANDIDATE_MAX_MS) {
    trip.slowCandidateAt = now;
    trip.slowCandidateFix = fix;
    return null;
  }
  if (elapsed < SLOW_CONFIRM_MS) return null;
  const p0 = fixPoint(trip.slowCandidateFix);
  const p1 = fixPoint(fix);
  if (!p0 || !p1) return null;
  const dist = haversine(p0, p1);
  const acc = Math.max(num(p0.acc, 0), num(p1.acc, 0), num(fix?.acc, 0));
  const minDist = Math.max(SLOW_MIN_DISPLACEMENT_M, acc * 0.25);
  if (dist < minDist) return null;
  return { at: trip.slowCandidateAt, fix: trip.slowCandidateFix || fix, kmh };
}

function action(type, extra = {}) {
  return { type, ...extra };
}

export function checkStageTimer(trip, now) {
  ensureStages(trip);
  if (trip.stageState !== 'briefStop') return [];
  const stop = openStopOf(trip);
  if (!stop) return [];
  if (now - stop.startedAt < STOP_TOLERANCE_MS) return [];
  // Se o carro começou a se arrastar antes dos 30 s, espera a confirmação do movimento lento
  // em vez de abrir o modal com o veículo já em deslocamento.
  if (trip.slowCandidateAt != null && (trip.slowCandidateAt - stop.startedAt) < STOP_TOLERANCE_MS) return [];
  const failedStage = closeStage(trip, stop.startedAt, null);
  stop.kind = 'long';
  stop.promptedAt = stop.startedAt + STOP_TOLERANCE_MS;
  trip.stageState = 'awaitingDecision';
  const actions = [];
  if (failedStage) actions.push(action('stage_ended', { stage: failedStage }));
  actions.push(action('prompt_decision', { stop }));
  return actions;
}

export function applyStageFix(trip, now, fix) {
  ensureStages(trip);
  if (trip.stageState === 'paused' || trip.stageState === 'finished') return [];
  const prevState = trip.stageState;
  const kmh = num(fix?.kmh, 0);
  const actions = [];

  if (trip.stageState === 'moving') {
    trip.slowCandidateAt = null;
    trip.slowCandidateFix = null;
    const stage = currentStage(trip);
    if (stage) stage.maxSpeedKmh = Math.max(stage.maxSpeedKmh || 0, kmh);
    if (kmh < STOP_KMH) {
      if (trip.stopCandidateAt == null) {
        trip.stopCandidateAt = now;
        trip.stopCandidateFix = fix;
      } else if (now - trip.stopCandidateAt >= STOP_CONFIRM_MS) {
        const at = trip.stopCandidateAt;
        const stopFix = trip.stopCandidateFix || fix;
        clearCandidates(trip);
        const stop = openStop(trip, at, stopFix, 'micro');
        trip.stageState = 'briefStop';
        actions.push(action('stop_started', { stop }));
        actions.push(...checkStageTimer(trip, now));
      }
    } else {
      trip.stopCandidateAt = null;
      trip.stopCandidateFix = null;
    }
    return actions;
  }

  const tryMove = (onConfirmed) => {
    if (kmh > MOVE_KMH) {
      if (trip.moveCandidateAt == null) {
        trip.moveCandidateAt = now;
        trip.moveCandidateFix = fix;
      } else if (now - trip.moveCandidateAt >= MOVE_CONFIRM_MS) {
        const at = trip.moveCandidateAt;
        const moveFix = trip.moveCandidateFix || fix;
        clearCandidates(trip);
        onConfirmed(at, moveFix, kmh);
        return true;
      }
    } else {
      trip.moveCandidateAt = null;
      trip.moveCandidateFix = null;
    }
    return false;
  };

  let confirmedMove = false;
  tryMove((at, moveFix) => {
    confirmedMove = true;
    const pending = openStopOf(trip);
    if (trip.stageState === 'briefStop') {
      const stop = closeStop(trip, at, 'moved');
      if (stop) actions.push(action('stop_ended', { stop }));
      const stage = currentStage(trip);
      trip.stageState = 'moving';
      if (stage) stage.maxSpeedKmh = Math.max(stage.maxSpeedKmh || 0, kmh);
      actions.push(action('resumed_same_stage', { stage }));
      return;
    }
    if (pending) {
      pending.resolution = pending.resolution || 'new_stage';
      const stop = closeStop(trip, at, pending.resolution);
      if (stop) actions.push(action('stop_ended', { stop }));
    }
    const stage = openStage(trip, at, moveFix, kmh);
    if (prevState === 'awaitingDecision') actions.push(action('decision_auto'));
    actions.push(action('stage_started', { stage }));
  });

  if (confirmedMove) {
    delete trip.stageStatePrevious;
    return actions;
  }

  const slow = updateSlowCandidate(trip, now, fix, kmh);
  if (slow) {
    const at = slow.at;
    const slowFix = slow.fix;
    const stop = openStopOf(trip);
    if (trip.stageState === 'briefStop' && stop && (at - stop.startedAt) <= STOP_TOLERANCE_MS) {
      clearCandidates(trip);
      const closed = closeStop(trip, at, 'moved');
      if (closed) actions.push(action('stop_ended', { stop: closed }));
      const stage = currentStage(trip);
      trip.stageState = 'moving';
      if (stage) stage.maxSpeedKmh = Math.max(stage.maxSpeedKmh || 0, slow.kmh);
      actions.push(action('resumed_same_stage', { stage }));
      delete trip.stageStatePrevious;
      return actions;
    }
    clearCandidates(trip);
    if (stop) {
      stop.resolution = stop.resolution || 'new_stage';
      const closed = closeStop(trip, at, stop.resolution);
      if (closed) actions.push(action('stop_ended', { stop: closed }));
    }
    const stage = openStage(trip, at, slowFix, slow.kmh);
    if (prevState === 'awaitingDecision') actions.push(action('decision_auto'));
    actions.push(action('stage_started', { stage }));
    delete trip.stageStatePrevious;
    return actions;
  }

  if (trip.stageState === 'briefStop' || trip.stageState === 'awaitingDecision') {
    actions.push(...checkStageTimer(trip, now));
  }

  return actions;
}

export function decideStage(trip, decision, now) {
  ensureStages(trip);
  if (trip.stageState !== 'awaitingDecision') return [];
  const actions = [];
  if (decision === 'new_stage') {
    const stop = openStopOf(trip);
    if (stop) stop.resolution = 'new_stage';
    trip.stageState = 'awaitingMovement';
    trip.stageStatePrevious = 'awaitingDecision';
    clearCandidates(trip);
    actions.push(action('decision_new_stage'));
    return actions;
  }
  if (decision === 'pause') {
    const stop = closeStop(trip, now, 'paused');
    if (stop) actions.push(action('stop_ended', { stop }));
    trip.stageState = 'paused';
    trip.pausedAt = now;
    clearCandidates(trip);
    actions.push(action('decision_pause'));
    return actions;
  }
  if (decision === 'finish') {
    const stop = closeStop(trip, now, 'finished');
    if (stop) actions.push(action('stop_ended', { stop }));
    trip.stageState = 'finished';
    clearCandidates(trip);
    actions.push(action('decision_finish'));
    return actions;
  }
  return [];
}

export function pauseStages(trip, now) {
  ensureStages(trip);
  if (trip.stageState === 'paused' || trip.stageState === 'finished') return [];
  const actions = [];
  const stage = closeStage(trip, now, null);
  if (stage) actions.push(action('stage_ended', { stage }));
  const stop = closeStop(trip, now, 'paused');
  if (stop) actions.push(action('stop_ended', { stop }));
  trip.stageState = 'paused';
  trip.pausedAt = now;
  clearCandidates(trip);
  return actions;
}

export function resumeStages(trip, now) {
  ensureStages(trip);
  if (trip.stageState !== 'paused') return [];
  if (trip.pausedAt) trip.pausedMs = num(trip.pausedMs, 0) + Math.max(0, now - trip.pausedAt);
  trip.pausedAt = 0;
  trip.stageState = 'awaitingMovement';
  clearCandidates(trip);
  return [action('resumed')];
}

export function finishStages(trip, now) {
  ensureStages(trip);
  if (trip.stageState === 'finished') return [];
  const actions = [];
  const stop = openStopOf(trip);
  if (trip.stageState === 'briefStop' && stop) {
    const closedStop = closeStop(trip, now, 'finished');
    if (closedStop) actions.push(action('stop_ended', { stop: closedStop }));
    const failedStage = closeStage(trip, stop.startedAt, null);
    if (failedStage) actions.push(action('stage_ended', { stage: failedStage }));
  } else {
    if (stop) {
      const closedStop = closeStop(trip, now, 'finished');
      if (closedStop) actions.push(action('stop_ended', { stop: closedStop }));
    }
    const stage = closeStage(trip, now, null);
    if (stage) actions.push(action('stage_ended', { stage }));
  }
  if (trip.pausedAt) {
    trip.pausedMs = num(trip.pausedMs, 0) + Math.max(0, now - trip.pausedAt);
    trip.pausedAt = 0;
  }
  trip.stageState = 'finished';
  clearCandidates(trip);
  return actions;
}

export function markBackground(trip, now, fix) {
  ensureStages(trip);
  const stop = openStopOf(trip);
  trip.background = {
    hiddenAt: now,
    state: trip.stageState,
    lastFix: {
      lat: Number.isFinite(fix?.lat) ? fix.lat : null,
      lon: Number.isFinite(fix?.lon) ? fix.lon : null,
      kmh: num(fix?.kmh, 0),
      acc: Number.isFinite(fix?.acc) ? fix.acc : null,
      t: Number.isFinite(fix?.t) ? fix.t : now,
    },
    stopStartedAt: stop?.startedAt ?? null,
  };
  return trip.background;
}

export function updateBackgroundSnapshot(trip, fix) {
  if (!trip.background) return;
  if (Number.isFinite(fix?.lat) && Number.isFinite(fix?.lon)) {
    trip.background.lastFix = {
      lat: fix.lat,
      lon: fix.lon,
      kmh: num(fix?.kmh, 0),
      acc: Number.isFinite(fix?.acc) ? fix.acc : null,
      t: Number.isFinite(fix?.t) ? fix.t : Date.now(),
    };
  }
  trip.background.state = trip.stageState;
  const stop = openStopOf(trip);
  trip.background.stopStartedAt = stop?.startedAt ?? null;
}

export function reconcileBackground(trip, now, fix) {
  ensureStages(trip);
  const bg = trip.background;
  trip.background = null;
  if (!bg) return [];
  if (trip.stageState === 'paused' || trip.stageState === 'finished') return [];

  const actions = [];
  const elapsed = Math.max(0, now - bg.hiddenAt);
  const kmh = num(fix?.kmh, 0);
  const movingNow = kmh > MOVE_KMH;
  const last = bg.lastFix;
  const p = fixPoint(fix);
  let displacement = null;
  if (last && last.lat != null && last.lon != null && p) {
    displacement = haversine({ lat: last.lat, lon: last.lon }, p);
  }
  const acc = Number.isFinite(fix?.acc) ? fix.acc : 0;
  const moved = displacement != null && displacement >= Math.max(30, acc * 2);

  if (elapsed >= GAP_MIN_MS) {
    const gap = {
      from: bg.hiddenAt,
      to: now,
      durationMs: elapsed,
      reason: 'background',
      lastLat: last?.lat ?? null,
      lastLon: last?.lon ?? null,
      resumeLat: p?.lat ?? null,
      resumeLon: p?.lon ?? null,
      displacementM: displacement != null ? Math.round(displacement) : null,
    };
    trip.gaps.push(gap);
    trip.gapMs = num(trip.gapMs, 0) + elapsed;
    actions.push(action('gap_detected', { gap }));
  }

  const prevState = bg.state;
  if (prevState === 'moving') {
    if (movingNow || moved) {
      actions.push(action('background_moving'));
    } else {
      const stage = closeStage(trip, bg.hiddenAt, last);
      if (stage) actions.push(action('stage_ended', { stage }));
      const stop = openStop(trip, bg.hiddenAt, last, 'micro');
      trip.stageState = 'briefStop';
      actions.push(action('stop_started', { stop }));
      actions.push(...checkStageTimer(trip, now));
    }
  } else if (prevState === 'briefStop') {
    const stop = openStopOf(trip);
    const startedAt = stop?.startedAt ?? bg.stopStartedAt ?? bg.hiddenAt;
    if (movingNow || moved) {
      if (now - startedAt <= STOP_TOLERANCE_MS) {
        const closedStop = closeStop(trip, now, 'moved');
        if (closedStop) actions.push(action('stop_ended', { stop: closedStop }));
        trip.stageState = 'moving';
        actions.push(action('resumed_same_stage', { stage: currentStage(trip) }));
      } else {
        const failedStage = closeStage(trip, startedAt, null);
        if (failedStage) actions.push(action('stage_ended', { stage: failedStage }));
        const closedStop = closeStop(trip, now, 'new_stage');
        if (closedStop) actions.push(action('stop_ended', { stop: closedStop }));
        const stage = openStage(trip, now, fix, kmh);
        actions.push(action('decision_auto'));
        actions.push(action('stage_started', { stage }));
      }
    } else {
      actions.push(...checkStageTimer(trip, now));
      if (trip.stageState === 'awaitingDecision') actions.push(action('prompt_decision', { stop: openStopOf(trip) }));
    }
  } else if (prevState === 'awaitingDecision') {
    if (movingNow || moved) {
      const closedStop = closeStop(trip, now, 'new_stage');
      if (closedStop) actions.push(action('stop_ended', { stop: closedStop }));
      const stage = openStage(trip, now, fix, kmh);
      actions.push(action('decision_auto'));
      actions.push(action('stage_started', { stage }));
    } else {
      actions.push(action('prompt_decision', { stop: openStopOf(trip) }));
    }
  } else if (prevState === 'awaitingMovement') {
    if (movingNow) {
      const pending = openStopOf(trip);
      if (pending) {
        pending.resolution = pending.resolution || 'new_stage';
        const closedStop = closeStop(trip, now, pending.resolution);
        if (closedStop) actions.push(action('stop_ended', { stop: closedStop }));
      }
      const stage = openStage(trip, now, fix, kmh);
      actions.push(action('stage_started', { stage }));
    }
  }
  return actions;
}

export function stopCountdownInfo(trip, now) {
  ensureStages(trip);
  if (trip.stageState !== 'briefStop') return null;
  const stop = openStopOf(trip);
  if (!stop) return null;
  const remainingMs = Math.max(0, STOP_TOLERANCE_MS - (now - stop.startedAt));
  return { stop, remainingMs, deadline: stop.startedAt + STOP_TOLERANCE_MS };
}

export function sortedStages(trip) {
  ensureStages(trip);
  return trip.stages.slice().sort((a, b) => (num(a.startedAt) - num(b.startedAt)) || (num(a.index) - num(b.index)));
}

export function sortedStops(trip) {
  ensureStages(trip);
  return trip.stops.slice().sort((a, b) => (num(a.startedAt) - num(b.startedAt)) || (num(a.index) - num(b.index)));
}

export function stageStopGroups(trip) {
  ensureStages(trip);
  const stages = sortedStages(trip);
  const stops = sortedStops(trip);
  const stageIds = new Set(stages.map((s) => s.id));
  const groups = new Map(stages.map((s) => [s.id, []]));
  const loose = [];
  for (const st of stops) {
    const key = stageIds.has(st.stageBefore) ? st.stageBefore : stageIds.has(st.stageAfter) ? st.stageAfter : null;
    if (key) groups.get(key).push(st);
    else loose.push(st);
  }
  return { stages, stops, groups, loose };
}

export function stageSummary(trip, now = Date.now()) {
  ensureStages(trip);
  const stages = trip.stages || [];
  const stops = trip.stops || [];
  let totalStageMs = 0;
  for (const s of stages) {
    totalStageMs += s.endedAt ? num(s.durationMs, 0) : Math.max(0, now - s.startedAt);
  }
  let stopInStageMs = 0;
  let stoppedMs = 0;
  for (const st of stops) {
    const d = st.endedAt ? num(st.durationMs, 0) : Math.max(0, now - st.startedAt);
    stoppedMs += d;
    if (st.kind !== 'long' && st.stageBefore) stopInStageMs += d;
  }
  const movingMs = Math.max(0, totalStageMs - stopInStageMs);
  const pausedMs = num(trip.pausedMs, 0) + (trip.pausedAt ? Math.max(0, now - trip.pausedAt) : 0);
  return {
    stageState: trip.stageState,
    stageCount: stages.length,
    stopCount: stops.length,
    longStopCount: stops.filter((s) => s.kind === 'long').length,
    microStopCount: stops.filter((s) => s.kind !== 'long').length,
    movingMs,
    stoppedMs,
    pausedMs,
    gapMs: num(trip.gapMs, 0),
  };
}
