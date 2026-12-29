import { fmt1, fmtDistance, fmtEta, fmtDuration, fmtShortClock, fmtDateTimeShort } from './js/util.js';

const $id = (id) => document.getElementById(id);
const APP_BASE = location.pathname === '/veloff' || location.pathname.startsWith('/veloff/') ? '/veloff' : '';
const pathParts = location.pathname.split('/').filter(Boolean);
const token = decodeURIComponent(pathParts[pathParts.length - 1] || '');

const el = {
  main: $id('liveMain'),
  error: $id('liveError'),
  errorText: $id('liveErrorText'),
  status: $id('liveStatus'),
  title: $id('liveTitle'),
  sub: $id('liveSub'),
  speed: $id('liveSpeed'),
  city: $id('liveCity'),
  progressSection: $id('liveProgressSection'),
  dest: $id('liveDest'),
  pct: $id('livePct'),
  bar: $id('liveProgressBar'),
  remain: $id('liveRemain'),
  eta: $id('liveEta'),
  distance: $id('liveDistance'),
  elapsed: $id('liveElapsed'),
  max: $id('liveMax'),
  points: $id('livePoints'),
  updated: $id('liveUpdated'),
  replayControls: $id('replayControls'),
  replayPlay: $id('replayPlayBtn'),
  replayRange: $id('replayRange'),
  replayClock: $id('replayClock'),
  replayInfo: $id('replayInfo'),
};

const state = {
  data: null,
  map: null,
  trackLine: null,
  routeLine: null,
  marker: null,
  mapFitted: false,
  eventSource: null,
  refreshTimer: null,
  refreshAt: 0,
  pollTimer: null,
  lastLive: null,
  replayIndex: 0,
  replayPlaying: false,
  replayStartWall: 0,
  replayStartT: 0,
  replayFactor: 1,
  replayRaf: 0,
  sseConnected: false,
};

function showError(text) {
  el.main.classList.add('hidden');
  el.error.classList.remove('hidden');
  if (text) el.errorText.textContent = text;
  document.title = 'VELOFF Live — link indisponível';
}

function initMap() {
  if (state.map || !window.L) return;
  const container = $id('liveMap');
  if (!container) return;
  state.map = L.map(container, { zoomControl: true, attributionControl: true });
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap',
  }).addTo(state.map);
  state.map.setView([-15.78, -47.93], 4);
  window.addEventListener('resize', () => {
    try { state.map?.invalidateSize(); } catch { /* ignore */ }
  });
}

function pointTime(point) {
  return Number.isFinite(point?.t) ? point.t : 0;
}

function latestPoint() {
  const pts = state.data?.points || [];
  return pts[pts.length - 1] || null;
}

function drawMap(initial = false) {
  if (!state.map || !window.L) return;
  const data = state.data;
  if (!data) return;
  const bounds = L.latLngBounds([]);
  const routePts = data.route?.points;
  if (Array.isArray(routePts) && routePts.length >= 2) {
    if (state.routeLine) state.routeLine.remove();
    state.routeLine = L.polyline(routePts.map((p) => [p[0], p[1]]), {
      color: '#00f5ff', weight: 4, opacity: 0.72, dashArray: '8 8',
    }).addTo(state.map);
    bounds.extend(state.routeLine.getBounds());
  }
  const points = data.points || [];
  const trackPts = points.map((p) => [p.lat, p.lon]);
  if (trackPts.length >= 2) {
    if (state.trackLine) state.trackLine.remove();
    state.trackLine = L.polyline(trackPts, { color: '#ff2bd6', weight: 4, opacity: 0.95 }).addTo(state.map);
    bounds.extend(state.trackLine.getBounds());
  } else if (trackPts.length === 1) {
    bounds.extend(trackPts[0]);
  }
  const live = state.lastLive;
  const markerPos = Number.isFinite(live?.lat) && Number.isFinite(live?.lon)
    ? [live.lat, live.lon]
    : (trackPts.length ? trackPts[trackPts.length - 1] : null);
  if (markerPos) {
    if (!state.marker) {
      state.marker = L.circleMarker(markerPos, {
        radius: 8, color: '#ffffff', weight: 2, fillColor: data.trip.status === 'finished' ? '#b388ff' : '#00f5ff', fillOpacity: 1,
      }).addTo(state.map);
    } else {
      state.marker.setLatLng(markerPos);
      state.marker.setStyle({ fillColor: data.trip.status === 'finished' ? '#b388ff' : '#00f5ff' });
    }
    bounds.extend(markerPos);
  }
  if (bounds.isValid() && !state.mapFitted) {
    state.map.fitBounds(bounds.pad(0.18), { maxZoom: 16 });
    state.mapFitted = true;
    setTimeout(() => { try { state.map?.invalidateSize(); } catch { /* ignore */ } }, 100);
  } else if (markerPos && state.mapFitted && data.trip.status !== 'finished') {
    const b = state.map.getBounds();
    if (!b.contains(markerPos)) state.map.panTo(markerPos, { animate: true });
  }
}

function isRecent(ms, windowMs = 35000) {
  return Number.isFinite(ms) && Date.now() - ms <= windowMs;
}

function updateStatusPill() {
  const trip = state.data?.trip;
  const live = state.lastLive;
  if (!trip) return;
  el.status.className = 'live-pill';
  if (trip.status === 'finished') {
    el.status.textContent = 'REPLAY';
    el.status.classList.add('replay');
  } else if (navigator.onLine === false) {
    el.status.textContent = 'SEM CONEXÃO';
    el.status.classList.add('offline');
  } else if (trip.status === 'paused') {
    el.status.textContent = 'PAUSADO';
    el.status.classList.add('stale');
  } else if (live?.updatedAt && isRecent(live.updatedAt)) {
    el.status.textContent = 'AO VIVO';
    el.status.classList.add('live');
  } else if (state.sseConnected) {
    el.status.textContent = 'AGUARDANDO SINAL';
    el.status.classList.add('stale');
  } else {
    el.status.textContent = 'RECONECTANDO';
    el.status.classList.add('stale');
  }
}

function renderLiveInfo() {
  const data = state.data;
  if (!data) return;
  const trip = data.trip;
  const live = state.lastLive;
  const points = data.points || [];
  const last = points[points.length - 1] || null;
  const statusText = trip.status === 'finished' ? 'Finalizado' : trip.status === 'paused' ? 'Pausado' : 'Em andamento';
  const started = fmtDateTimeShort(trip.startedAt);
  const ended = trip.endedAt ? ` → ${fmtShortClock(trip.endedAt)}` : '';
  el.title.textContent = trip.name || 'Trajeto';
  el.sub.textContent = `${statusText} · ${started}${ended}`;
  document.title = `${trip.name || 'Trajeto'} — VELOFF Live`;

  const finished = trip.status === 'finished';
  if (finished) {
    const idx = replayPointIndex();
    const p = points[idx] || last;
    el.speed.textContent = Number.isFinite(p?.kmh) ? String(Math.round(p.kmh)) : '—';
  } else {
    const speed = Number.isFinite(live?.speedKmh) ? live.speedKmh : (last?.kmh ?? 0);
    el.speed.textContent = String(Math.round(speed));
  }
  const city = live?.city || null;
  const cityState = live?.state || null;
  el.city.textContent = city ? `Localidade: ${city}${cityState ? ` · ${cityState}` : ''}` : 'Localidade ainda não identificada';

  const dest = trip.destinationName;
  const progress = Number.isFinite(live?.progress) ? live.progress : null;
  if (dest && progress != null) {
    el.progressSection.classList.remove('hidden');
    el.dest.textContent = dest;
    const pct = Math.round(Math.min(1, Math.max(0, progress)) * 100);
    el.pct.textContent = `${pct}%`;
    el.bar.style.width = `${pct}%`;
    el.remain.textContent = Number.isFinite(live.remainingM) ? `Restam ${fmtDistance(live.remainingM)}` : 'Restante —';
    el.eta.textContent = Number.isFinite(live.etaS) ? `Chegada em ~${fmtEta(live.etaS)}` : 'Chegada —';
  } else {
    el.progressSection.classList.add('hidden');
  }

  if (finished) {
    el.distance.textContent = fmtDistance(trip.distanceM || 0);
    el.elapsed.textContent = fmtDuration(trip.elapsedMs || 0);
    el.max.textContent = `${fmt1(trip.maxSpeedKmh || 0)} km/h`;
  } else {
    el.distance.textContent = fmtDistance(live?.distanceM ?? trip.distanceM ?? 0);
    el.elapsed.textContent = fmtDuration(live?.elapsedMs ?? trip.elapsedMs ?? 0);
    el.max.textContent = `${fmt1(trip.maxSpeedKmh || 0)} km/h`;
  }
  el.points.textContent = String(points.length);

  const stamp = live?.updatedAt || trip.updatedAt;
  el.updated.textContent = stamp
    ? `Última atualização: ${fmtShortClock(stamp)}${isRecent(stamp) ? '' : ' (sem sinal recente)'}`
    : 'Última atualização: —';

  el.replayControls.classList.toggle('hidden', !finished);
  if (finished) setupReplay(points);
  updateStatusPill();
}

function replayPointIndex() {
  const points = state.data?.points || [];
  if (!points.length) return 0;
  return Math.min(points.length - 1, Math.max(0, state.replayIndex));
}

function setupReplay(points) {
  if (!points.length) {
    el.replayRange.max = '0';
    el.replayRange.disabled = true;
    el.replayPlay.disabled = true;
    el.replayClock.textContent = '00:00:00';
    el.replayInfo.textContent = 'Sem pontos gravados';
    return;
  }
  el.replayRange.disabled = false;
  el.replayPlay.disabled = false;
  el.replayRange.max = String(points.length - 1);
  state.replayIndex = Math.min(state.replayIndex, points.length - 1);
  el.replayRange.value = String(state.replayIndex);
  updateReplayUI();
}

function updateReplayUI() {
  const data = state.data;
  if (!data) return;
  const points = data.points || [];
  if (!points.length) return;
  const idx = replayPointIndex();
  const p = points[idx];
  const start = data.trip.startedAt || points[0].t;
  el.replayClock.textContent = fmtDuration(Math.max(0, pointTime(p) - start));
  el.replayInfo.textContent = `${idx + 1} / ${points.length} · ${fmtDistance(data.trip.distanceM || 0)} totais`;
  el.replayRange.value = String(idx);
  if (state.marker && Number.isFinite(p.lat) && Number.isFinite(p.lon)) {
    state.marker.setLatLng([p.lat, p.lon]);
  }
}

function stopReplay() {
  state.replayPlaying = false;
  cancelAnimationFrame(state.replayRaf);
  state.replayRaf = 0;
  el.replayPlay.textContent = '▶';
  el.replayPlay.setAttribute('aria-label', 'Reproduzir replay');
}

function replayFrame(now) {
  if (!state.replayPlaying) return;
  const points = state.data?.points || [];
  if (!points.length) { stopReplay(); return; }
  const firstT = pointTime(points[0]);
  const lastT = pointTime(points[points.length - 1]);
  const targetT = state.replayStartT + (now - state.replayStartWall) * state.replayFactor;
  let idx = state.replayIndex;
  while (idx < points.length - 1 && pointTime(points[idx + 1]) <= targetT) idx += 1;
  state.replayIndex = idx;
  updateReplayUI();
  if (idx >= points.length - 1 || targetT >= lastT) {
    stopReplay();
    el.replayPlay.textContent = '↺';
    el.replayPlay.setAttribute('aria-label', 'Reproduzir novamente');
    return;
  }
  state.replayRaf = requestAnimationFrame(replayFrame);
}

function toggleReplay() {
  const points = state.data?.points || [];
  if (!points.length) return;
  if (state.replayPlaying) {
    stopReplay();
    return;
  }
  if (state.replayIndex >= points.length - 1) state.replayIndex = 0;
  const firstT = pointTime(points[0]);
  const lastT = pointTime(points[points.length - 1]);
  const totalSec = Math.max(1, (lastT - firstT) / 1000);
  state.replayFactor = Math.max(1, totalSec / 45);
  state.replayStartWall = performance.now();
  state.replayStartT = pointTime(points[state.replayIndex]);
  state.replayPlaying = true;
  el.replayPlay.textContent = '❚❚';
  el.replayPlay.setAttribute('aria-label', 'Pausar replay');
  state.replayRaf = requestAnimationFrame(replayFrame);
}

async function refresh(force = false) {
  if (!token) { showError(); return; }
  const now = Date.now();
  if (!force && now - state.refreshAt < 1200) {
    if (!state.refreshTimer) {
      state.refreshTimer = setTimeout(() => {
        state.refreshTimer = null;
        refresh(true);
      }, 1300);
    }
    return;
  }
  state.refreshAt = now;
  try {
    const res = await fetch(`${APP_BASE}/api/live/${encodeURIComponent(token)}`, { cache: 'no-store' });
    if (res.status === 404 || res.status === 410) {
      showError('Este link ao vivo não existe, expirou ou foi cancelado.');
      closeStream();
      return;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const previousStatus = state.data?.trip?.status;
    state.data = data;
    state.lastLive = data.live || null;
    const initial = !state.map;
    initMap();
    if (data.trip?.status === 'finished' && previousStatus && previousStatus !== 'finished') {
      stopReplay();
    }
    drawMap(initial);
    renderLiveInfo();
    if (initial && data.trip?.status === 'finished') {
      if (!state.replayStartedOnce) {
        state.replayStartedOnce = true;
        state.replayIndex = 0;
        updateReplayUI();
      }
    }
  } catch (err) {
    if (!state.data) {
      el.sub.textContent = 'Não foi possível carregar agora. Tentando novamente…';
    }
    updateStatusPill();
  }
}

function closeStream() {
  if (state.eventSource) {
    try { state.eventSource.close(); } catch { /* ignore */ }
    state.eventSource = null;
  }
  state.sseConnected = false;
}

function connectStream() {
  if (!('EventSource' in window) || !token) return;
  closeStream();
  const es = new EventSource(`${APP_BASE}/api/live/${encodeURIComponent(token)}/stream`);
  state.eventSource = es;
  es.onopen = () => {
    state.sseConnected = true;
    updateStatusPill();
  };
  es.addEventListener('hello', () => {
    state.sseConnected = true;
    refresh();
  });
  es.addEventListener('update', (event) => {
    try {
      const payload = JSON.parse(event.data);
      if (payload.live) {
        state.lastLive = { ...(state.lastLive || {}), ...payload.live };
        if (state.data) {
          state.data.live = state.lastLive;
          renderLiveInfo();
          drawMap(false);
        }
      }
    } catch { /* ignora payload inválido */ }
    refresh();
  });
  es.addEventListener('revoked', () => {
    closeStream();
    showError('O link ao vivo foi cancelado pelo motorista.');
  });
  es.onerror = () => {
    state.sseConnected = false;
    updateStatusPill();
  };
}

function bindReplay() {
  el.replayPlay.addEventListener('click', toggleReplay);
  el.replayRange.addEventListener('input', () => {
    stopReplay();
    state.replayIndex = Number(el.replayRange.value) || 0;
    updateReplayUI();
  });
}

async function init() {
  if (!token) {
    showError();
    return;
  }
  bindReplay();
  initMap();
  window.addEventListener('online', () => { refresh(true); connectStream(); });
  window.addEventListener('offline', updateStatusPill);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(true); });
  await refresh(true);
  if (!state.data) {
    setTimeout(() => refresh(true), 3000);
  }
  connectStream();
  state.pollTimer = setInterval(() => {
    if (!document.hidden) refresh();
  }, 10000);
}

init();
