(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const el = {
    gpsPill: $('gpsPill'),
    gpsPillText: $('gpsPillText'),
    netPill: $('netPill'),
    installBtn: $('installBtn'),
    fullscreenBtn: $('fullscreenBtn'),
    compass: document.querySelector('.compass'),
    compassArrow: $('compassArrow'),
    headingText: $('headingText'),
    gauge: $('gauge'),
    gaugeWrap: $('gaugeWrap'),
    gaugeTicks: $('gaugeTicks'),
    gaugeProgress: $('gaugeProgress'),
    gaugeTip: $('gaugeTip'),
    peakMarker: $('peakMarker'),
    peakBadge: $('peakBadge'),
    speedValue: $('speedValue'),
    speedMs: $('speedMs'),
    startBtn: $('startBtn'),
    startLabel: $('startLabel'),
    startIco: $('startIco'),
    markBtn: $('markBtn'),
    resetBtn: $('resetBtn'),
    runningHint: $('runningHint'),
    statTimeVal: $('statTimeVal'),
    statDistVal: $('statDistVal'),
    statDistUnit: $('statDistUnit'),
    statAvgVal: $('statAvgVal'),
    statAvgMoveVal: $('statAvgMoveVal'),
    statMaxVal: $('statMaxVal'),
    statMovingVal: $('statMovingVal'),
    statAltVal: $('statAltVal'),
    statAccVal: $('statAccVal'),
    elevUp: $('elevUp'),
    elevDown: $('elevDown'),
    elevMax: $('elevMax'),
    elevMin: $('elevMin'),
    spark: $('spark'),
    route: $('route'),
    routePoints: $('routePoints'),
    recordCard: $('recordCard'),
    recordSpeed: $('recordSpeed'),
    recordInfo: $('recordInfo'),
    copyRecordBtn: $('copyRecordBtn'),
    mapRecordLink: $('mapRecordLink'),
    exportBtn: $('exportBtn'),
    toast: $('toast'),
  };

  const MAX_GAUGE = 200;
  const CX = 160;
  const CY = 160;
  const ARC_R = 112;
  const STORAGE_KEY = 'veloff.trip.v1';
  const EARTH_R = 6371000;
  const ACCEPT_ACCURACY = 60;
  const MOVING_SPEED = 2;
  const MAX_TRACK = 20000;
  const HISTORY_MS = 60000;

  const state = {
    mode: 'idle',
    accumulatedMs: 0,
    movingMs: 0,
    lastResume: 0,
    distanceM: 0,
    maxSpeed: 0,
    maxPos: null,
    maxTime: 0,
    tripStart: 0,
    track: [],
    altitude: { min: null, max: null, up: 0, down: 0, last: null },
    lastFix: null,
    smoothed: 0,
    hasSpeed: false,
    heading: null,
    currentAlt: null,
    currentAcc: null,
    watchId: null,
    wakeLock: null,
    history: [],
    lastPersist: 0,
  };

  let toastTimer = null;
  let lastRecordToast = 0;
  let deferredPrompt = null;

  const toRad = (d) => (d * Math.PI) / 180;

  const clampNum = (v) => Math.max(0, Number.isFinite(v) ? v : 0);

  function fmt1(n) {
    const v = Number.isFinite(n) ? n : 0;
    return (Math.round(v * 10) / 10).toLocaleString('pt-BR', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
  }

  function fmt2(n) {
    const v = Number.isFinite(n) ? n : 0;
    return v.toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  function fmtDuration(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function haversine(a, b) {
    const dLat = toRad(b.lat - a.lat);
    const dLon = toRad(b.lon - a.lon);
    const s =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
    return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(s)));
  }

  function bearing(a, b) {
    const p1 = toRad(a.lat);
    const p2 = toRad(b.lat);
    const dl = toRad(b.lon - a.lon);
    const y = Math.sin(dl) * Math.cos(p2);
    const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
    return (Math.atan2(y, x) * 180) / Math.PI;
  }

  function normHeading(h) {
    return ((h % 360) + 360) % 360;
  }

  function showToast(msg, ms = 2400) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('show'), ms);
  }

  function vibrate(pattern) {
    if (navigator.vibrate) {
      try { navigator.vibrate(pattern); } catch (_) { /* ignore */ }
    }
  }

  function setGps(status, text) {
    el.gpsPill.className = `pill pill-${status}`;
    el.gpsPillText.textContent = text;
  }

  function updateNet() {
    const on = navigator.onLine;
    el.netPill.textContent = on ? 'ONLINE' : 'OFFLINE';
    el.netPill.className = `pill ${on ? 'pill-on' : 'pill-off'}`;
  }

  function buildTicks() {
    const frag = document.createDocumentFragment();
    for (let v = 0; v <= MAX_GAUGE; v += 10) {
      const major = v % 50 === 0;
      const ang = toRad(135 + (270 * v) / MAX_GAUGE);
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      const rOuter = major ? 132 : 127;
      const rInner = 123;
      const line = document.createElementNS(SVG_NS, 'line');
      line.setAttribute('x1', (CX + cos * rOuter).toFixed(2));
      line.setAttribute('y1', (CY + sin * rOuter).toFixed(2));
      line.setAttribute('x2', (CX + cos * rInner).toFixed(2));
      line.setAttribute('y2', (CY + sin * rInner).toFixed(2));
      line.setAttribute('class', `tick-line${major ? ' major' : ''}`);
      frag.appendChild(line);
      if (major) {
        const text = document.createElementNS(SVG_NS, 'text');
        text.setAttribute('x', (CX + cos * 142).toFixed(2));
        text.setAttribute('y', (CY + sin * 142).toFixed(2));
        text.setAttribute('class', 'tick-label');
        text.textContent = String(v);
        frag.appendChild(text);
      }
    }
    el.gaugeTicks.appendChild(frag);
  }

  function renderSpeed(kmh) {
    const safe = clampNum(kmh);
    el.speedValue.textContent = String(Math.round(safe));
    el.speedMs.textContent = fmt1(safe / 3.6);

    const frac = Math.min(safe, MAX_GAUGE) / MAX_GAUGE;
    el.gaugeProgress.style.strokeDashoffset = String(75 * (1 - frac));

    const ang = toRad(135 + 270 * frac);
    const tipX = CX + Math.cos(ang) * ARC_R;
    const tipY = CY + Math.sin(ang) * ARC_R;
    el.gaugeTip.setAttribute('cx', tipX.toFixed(2));
    el.gaugeTip.setAttribute('cy', tipY.toFixed(2));
    el.gaugeTip.style.opacity = safe > 0.6 ? '1' : '0';

    const color =
      safe < 60 ? '#00f5ff' : safe < 110 ? '#c6ff00' : safe < 160 ? '#ff8a00' : '#ff2bd6';
    const glow =
      safe < 60
        ? 'rgba(0,245,255,.55)'
        : safe < 110
          ? 'rgba(198,255,0,.5)'
          : safe < 160
            ? 'rgba(255,138,0,.55)'
            : 'rgba(255,43,214,.6)';
    el.gaugeWrap.style.setProperty('--speed-color', color);
    el.gaugeWrap.style.setProperty('--speed-glow', glow);
  }

  function updatePeakMarker() {
    if (state.maxSpeed > 0) {
      const frac = Math.min(state.maxSpeed, MAX_GAUGE) / MAX_GAUGE;
      const ang = toRad(135 + 270 * frac);
      const x = CX + Math.cos(ang) * ARC_R;
      const y = CY + Math.sin(ang) * ARC_R;
      el.peakMarker.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
      el.peakMarker.classList.remove('is-hidden');
    } else {
      el.peakMarker.classList.add('is-hidden');
    }
  }

  function updateCompass() {
    if (state.heading == null) {
      el.compass.classList.add('no-heading');
      el.headingText.textContent = '—°';
      return;
    }
    el.compass.classList.remove('no-heading');
    el.compassArrow.setAttribute('transform', `rotate(${state.heading.toFixed(1)} 40 40)`);
    el.headingText.textContent = `${Math.round(state.heading)}°`;
  }

  function updateRecordUI() {
    const has = state.maxSpeed > 0 && state.maxPos;
    el.recordSpeed.textContent = has ? `${fmt1(state.maxSpeed)} km/h` : '— km/h';
    if (has) {
      const p = state.maxPos;
      const when = state.maxTime
        ? new Date(state.maxTime).toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false,
          })
        : '—';
      const alt = Number.isFinite(p.alt) ? ` · ${Math.round(p.alt)} m` : '';
      el.recordInfo.innerHTML = `Lat ${p.lat.toFixed(5)} · Lon ${p.lon.toFixed(5)}<br><small>±${Math.round(p.acc || 0)} m · ${when}${alt}</small>`;
      el.mapRecordLink.setAttribute(
        'href',
        `https://www.google.com/maps?q=${p.lat.toFixed(6)},${p.lon.toFixed(6)}`
      );
    } else {
      el.recordInfo.textContent = 'Ainda sem recorde registrado.';
      el.mapRecordLink.removeAttribute('href');
    }
    el.copyRecordBtn.classList.toggle('is-disabled', !has);
    el.mapRecordLink.classList.toggle('is-disabled', !has);
  }

  function elapsedMs() {
    return state.accumulatedMs + (state.mode === 'running' ? Date.now() - state.lastResume : 0);
  }

  function updateStats() {
    const elapsed = elapsedMs();
    el.statTimeVal.textContent = fmtDuration(elapsed);
    el.statMovingVal.textContent = fmtDuration(state.movingMs);

    if (state.distanceM >= 1000) {
      el.statDistVal.textContent = fmt2(state.distanceM / 1000);
      el.statDistUnit.textContent = 'km';
    } else {
      el.statDistVal.textContent = String(Math.round(state.distanceM));
      el.statDistUnit.textContent = 'm';
    }

    const avg = elapsed > 1000 ? (state.distanceM / (elapsed / 1000)) * 3.6 : 0;
    const avgMove = state.movingMs > 1000 ? (state.distanceM / (state.movingMs / 1000)) * 3.6 : 0;
    el.statAvgVal.textContent = fmt1(avg);
    el.statAvgMoveVal.textContent = fmt1(avgMove);
    el.statMaxVal.textContent = fmt1(state.maxSpeed);
    el.peakBadge.textContent = String(Math.round(state.maxSpeed));

    el.statAltVal.textContent = state.currentAlt == null ? '—' : String(Math.round(state.currentAlt));
    el.statAccVal.textContent = state.currentAcc == null ? '—' : String(Math.round(state.currentAcc));

    const a = state.altitude;
    el.elevUp.textContent = `+${Math.round(a.up)} m`;
    el.elevDown.textContent = `−${Math.round(a.down)} m`;
    el.elevMax.textContent = a.max == null ? '—' : `${Math.round(a.max)} m`;
    el.elevMin.textContent = a.min == null ? '—' : `${Math.round(a.min)} m`;
    el.routePoints.textContent = `${state.track.length} pts`;
  }

  function updateModeUI() {
    const mode = state.mode;
    el.startBtn.classList.toggle('mode-running', mode === 'running');
    el.startBtn.classList.toggle('mode-paused', mode === 'paused');
    if (mode === 'running') {
      el.startLabel.textContent = 'PAUSAR';
      el.startIco.textContent = '❚❚';
      el.runningHint.textContent = 'Registrando trajeto · mantenha o app aberto';
    } else if (mode === 'paused') {
      el.startLabel.textContent = 'RETOMAR';
      el.startIco.textContent = '▶';
      el.runningHint.textContent = 'Viagem pausada · toque em RETOMAR para continuar';
    } else {
      el.startLabel.textContent = 'INICIAR';
      el.startIco.textContent = '▶';
      el.runningHint.textContent = 'Pressione INICIAR para registrar seu trajeto';
    }
  }

  function clearTripData() {
    state.accumulatedMs = 0;
    state.movingMs = 0;
    state.lastResume = 0;
    state.distanceM = 0;
    state.maxSpeed = 0;
    state.maxPos = null;
    state.maxTime = 0;
    state.tripStart = 0;
    state.track = [];
    state.altitude = { min: null, max: null, up: 0, down: 0, last: null };
  }

  function registerMax(kmh, fix) {
    const prev = state.maxSpeed;
    state.maxSpeed = kmh;
    state.maxPos = { lat: fix.lat, lon: fix.lon, acc: fix.acc, alt: fix.alt };
    state.maxTime = fix.t;
    updatePeakMarker();
    updateRecordUI();
    el.recordCard.classList.remove('flash');
    void el.recordCard.offsetWidth;
    el.recordCard.classList.add('flash');

    if (kmh >= 5) vibrate(35);
    const now = Date.now();
    const worthy =
      kmh >= 5 &&
      (prev === 0 ? kmh >= 10 : kmh - prev >= 1.5) &&
      now - lastRecordToast > 2500;
    if (worthy) {
      lastRecordToast = now;
      showToast(`Novo recorde: ${fmt1(kmh)} km/h`);
    }
  }

  function updateAltitude(fix) {
    if (fix.alt == null) return;
    const a = state.altitude;
    if (a.last != null) {
      const diff = fix.alt - a.last;
      if (diff > 0.6) {
        a.up += diff;
        a.last = fix.alt;
      } else if (diff < -0.6) {
        a.down += -diff;
        a.last = fix.alt;
      }
    } else {
      a.last = fix.alt;
    }
    if (a.min == null || fix.alt < a.min) a.min = fix.alt;
    if (a.max == null || fix.alt > a.max) a.max = fix.alt;
  }

  function pushTrack(fix, kmh) {
    if (state.track.length >= MAX_TRACK) return false;
    const last = state.track[state.track.length - 1];
    if (last) {
      const moved = haversine({ lat: last.lat, lon: last.lon }, fix);
      const elapsed = (fix.t - last.t) / 1000;
      if (moved < 1 && elapsed < 2) return false;
    }
    state.track.push({
      lat: fix.lat,
      lon: fix.lon,
      alt: fix.alt,
      acc: fix.acc,
      t: fix.t,
      kmh: Math.round(kmh * 10) / 10,
    });
    return true;
  }

  function pruneHistory(now) {
    while (state.history.length && now - state.history[0].t > HISTORY_MS + 2000) {
      state.history.shift();
    }
  }

  function onPosition(pos) {
    const c = pos.coords;
    const t = pos.timestamp || Date.now();
    const acc = Number.isFinite(c.accuracy) ? c.accuracy : 999;
    const fix = {
      lat: c.latitude,
      lon: c.longitude,
      alt: Number.isFinite(c.altitude) ? c.altitude : null,
      acc,
      t,
      heading:
        Number.isFinite(c.heading) && c.heading >= 0 && c.heading <= 360 ? c.heading : null,
    };

    const prev = state.lastFix;
    let dt = 0;
    let calcSpeed = null;
    if (prev) {
      dt = (t - prev.t) / 1000;
      if (dt > 0.2 && dt < 30) {
        const d = haversine(prev, fix);
        if (d < 500) {
          const minMove = Math.max(1.2, acc * 0.25);
          calcSpeed = d > minMove ? d / dt : 0;
          if (fix.heading == null && d > 3 && dt > 0.5) {
            fix.heading = normHeading(bearing(prev, fix));
          }
        }
      }
    }

    let raw = null;
    const gpsSpeed = Number.isFinite(c.speed) ? c.speed : null;
    if (gpsSpeed != null && gpsSpeed >= 0 && gpsSpeed < 120) raw = gpsSpeed;
    else if (calcSpeed != null && calcSpeed < 120) raw = calcSpeed;
    if (raw == null) raw = 0;
    if (acc > 80) raw = Math.min(raw, 8);

    const kmhRaw = raw * 3.6;
    if (!state.hasSpeed) {
      state.smoothed = kmhRaw;
      state.hasSpeed = true;
    } else {
      const alpha = kmhRaw < state.smoothed ? 0.7 : 0.55;
      state.smoothed += (kmhRaw - state.smoothed) * alpha;
    }
    if (kmhRaw < 0.5 && state.smoothed < 5) state.smoothed = 0;
    if (state.smoothed < 0.6) state.smoothed = 0;
    const kmh = state.smoothed;

    state.currentAlt = fix.alt;
    state.currentAcc = acc;
    if (fix.heading != null) state.heading = fix.heading;

    renderSpeed(kmh);
    updateCompass();

    state.history.push({ t, kmh });
    pruneHistory(t);

    if (acc <= 20) setGps('ok', `GPS ativo · ±${Math.round(acc)} m`);
    else if (acc <= 60) setGps('warn', `Sinal médio · ±${Math.round(acc)} m`);
    else setGps('err', `Sinal fraco · ±${Math.round(acc)} m`);

    let routeChanged = false;

    if (state.mode === 'running' && prev && dt > 0.2 && dt < 30) {
      const accepted = acc <= ACCEPT_ACCURACY;
      const d = haversine(prev, fix);
      if (accepted && d < 250) {
        const stepSpeed = d / dt;
        const minStep = Math.max(0.8, acc * 0.12);
        if (stepSpeed < 90 && stepSpeed > 0.3 && d > minStep) {
          state.distanceM += d;
        }
      }
      if (kmh >= MOVING_SPEED) state.movingMs += Math.min(dt, 5) * 1000;
      if (accepted) updateAltitude(fix);
      if (accepted && pushTrack(fix, kmh)) routeChanged = true;

      const margin = acc <= 25 ? 0.2 : acc <= 45 ? 2 : 5;
      if (accepted && kmh >= 3 && kmh > state.maxSpeed + margin) {
        registerMax(kmh, fix);
        routeChanged = true;
      }
    }

    state.lastFix = fix;

    updateStats();
    drawSpark();
    if (routeChanged || state.mode === 'running') drawRoute();
  }

  function onGeoError(err) {
    state.hasSpeed = false;
    state.smoothed = 0;
    if (err && err.code === 1) {
      setGps('err', 'Localização bloqueada');
      showToast('Permita o acesso à localização para usar o velocímetro', 3600);
      if (state.mode === 'running') pauseTrip();
      stopWatch();
      el.speedValue.textContent = '0';
      el.speedMs.textContent = '0,0';
      renderSpeed(0);
    } else if (err && err.code === 3) {
      setGps('warn', 'GPS sem resposta');
    } else {
      setGps('warn', 'Sem sinal de GPS');
    }
  }

  function startWatch() {
    if (state.watchId != null) return;
    if (!('geolocation' in navigator)) {
      setGps('err', 'Geolocalização indisponível');
      showToast('Este navegador não suporta geolocalização');
      return;
    }
    state.watchId = navigator.geolocation.watchPosition(onPosition, onGeoError, {
      enableHighAccuracy: true,
      maximumAge: 0,
      timeout: 12000,
    });
  }

  function stopWatch() {
    if (state.watchId != null) {
      navigator.geolocation.clearWatch(state.watchId);
      state.watchId = null;
    }
  }

  async function acquireWakeLock() {
    if (state.wakeLock || !('wakeLock' in navigator)) return;
    try {
      state.wakeLock = await navigator.wakeLock.request('screen');
      state.wakeLock.addEventListener('release', () => {
        state.wakeLock = null;
      });
    } catch (_) {
      state.wakeLock = null;
    }
  }

  function releaseWakeLock() {
    if (state.wakeLock) {
      try { state.wakeLock.release(); } catch (_) { /* ignore */ }
      state.wakeLock = null;
    }
  }

  function handleStartClick() {
    if (state.mode === 'running') {
      pauseTrip();
      return;
    }
    if (state.mode === 'paused') {
      resumeTrip();
      return;
    }
    clearTripData();
    state.mode = 'running';
    state.tripStart = Date.now();
    state.lastResume = Date.now();
    state.lastFix = null;
    startWatch();
    acquireWakeLock();
    updateModeUI();
    updateStats();
    updatePeakMarker();
    updateRecordUI();
    drawRoute();
    saveTrip();
    showToast('Viagem iniciada');
    vibrate(25);
  }

  function pauseTrip() {
    if (state.mode !== 'running') return;
    state.accumulatedMs += Date.now() - state.lastResume;
    state.lastResume = 0;
    state.mode = 'paused';
    releaseWakeLock();
    updateModeUI();
    updateStats();
    saveTrip();
    showToast('Viagem pausada');
  }

  function resumeTrip() {
    if (state.mode !== 'paused') return;
    state.mode = 'running';
    state.lastResume = Date.now();
    state.lastFix = null;
    startWatch();
    acquireWakeLock();
    updateModeUI();
    saveTrip();
    showToast('Viagem retomada');
    vibrate(20);
  }

  function resetTrip() {
    const had =
      state.mode !== 'idle' ||
      state.distanceM > 0 ||
      state.accumulatedMs > 0 ||
      state.track.length > 0;
    state.mode = 'idle';
    clearTripData();
    releaseWakeLock();
    try { localStorage.removeItem(STORAGE_KEY); } catch (_) { /* ignore */ }
    updateModeUI();
    updateStats();
    updatePeakMarker();
    updateRecordUI();
    drawRoute();
    if (had) showToast('Viagem zerada');
  }

  function markPoint() {
    if (state.mode !== 'running') {
      showToast('Inicie a viagem para marcar pontos');
      return;
    }
    if (!state.lastFix) {
      showToast('Aguardando sinal de GPS');
      return;
    }
    if (state.track.length >= MAX_TRACK) {
      showToast('Limite de pontos atingido');
      return;
    }
    const f = state.lastFix;
    state.track.push({
      lat: f.lat,
      lon: f.lon,
      alt: f.alt,
      acc: f.acc,
      t: Date.now(),
      kmh: Math.round(state.smoothed * 10) / 10,
      mark: true,
    });
    drawRoute();
    updateStats();
    showToast('Ponto marcado');
    vibrate(15);
  }

  function setupCanvas(canvas) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return null;
    const targetW = Math.round(w * dpr);
    const targetH = Math.round(h * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }

  function drawSpark() {
    const c = setupCanvas(el.spark);
    if (!c) return;
    const { ctx, w, h } = c;
    ctx.clearRect(0, 0, w, h);

    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(120,140,255,.1)';
    for (let i = 1; i < 4; i++) {
      const y = Math.round((h * i) / 4) + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    const now = Date.now();
    const hist = state.history;
    pruneHistory(now);

    ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, monospace';

    if (hist.length < 2) {
      ctx.fillStyle = 'rgba(143,152,196,.65)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('AGUARDANDO DADOS DE VELOCIDADE…', w / 2, h / 2);
      return;
    }

    let maxV = 20;
    for (const p of hist) if (p.kmh > maxV) maxV = p.kmh;
    maxV = Math.max(20, Math.ceil((maxV * 1.15) / 10) * 10);

    const padL = 40;
    const padR = 12;
    const padT = 12;
    const padB = 14;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const xOf = (t) => padL + plotW * (1 - (now - t) / HISTORY_MS);
    const yOf = (v) => padT + plotH * (1 - Math.min(v, maxV) / maxV);

    const visible = hist.filter((p) => xOf(p.t) >= padL - 4);
    if (visible.length < 2) {
      ctx.fillStyle = 'rgba(143,152,196,.65)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('AGUARDANDO DADOS DE VELOCIDADE…', w / 2, h / 2);
      return;
    }

    const first = visible[0];
    const last = visible[visible.length - 1];
    const firstX = xOf(first.t);
    const lastX = xOf(last.t);
    const lastY = yOf(last.kmh);

    const trace = () => {
      ctx.beginPath();
      visible.forEach((p, i) => {
        const x = xOf(p.t);
        const y = yOf(p.kmh);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
    };

    ctx.save();
    const fillGrad = ctx.createLinearGradient(0, padT, 0, h - padB);
    fillGrad.addColorStop(0, 'rgba(0,245,255,.32)');
    fillGrad.addColorStop(1, 'rgba(0,245,255,0)');
    trace();
    ctx.lineTo(lastX, h - padB);
    ctx.lineTo(firstX, h - padB);
    ctx.closePath();
    ctx.fillStyle = fillGrad;
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = '#00f5ff';
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.shadowColor = 'rgba(0,245,255,.8)';
    ctx.shadowBlur = 10;
    trace();
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.fillStyle = '#eaffff';
    ctx.shadowColor = '#00f5ff';
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.arc(lastX, lastY, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = 'rgba(143,152,196,.8)';
    ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(maxV), padL - 7, padT + 2);
    ctx.fillText('0', padL - 7, h - padB);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = 'rgba(143,152,196,.55)';
    ctx.fillText('km/h', 10, 9);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillText('agora', w - 8, h - 4);
  }

  function drawRoute() {
    const c = setupCanvas(el.route);
    if (!c) return;
    const { ctx, w, h } = c;
    ctx.clearRect(0, 0, w, h);

    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(120,140,255,.07)';
    const grid = 32;
    for (let x = grid; x < w; x += grid) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, h);
      ctx.stroke();
    }
    for (let y = grid; y < h; y += grid) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(w, y + 0.5);
      ctx.stroke();
    }

    ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = 'rgba(143,152,196,.7)';
    ctx.fillText('N ↑', 10, 9);

    const pts = state.track;
    if (!pts.length) {
      ctx.fillStyle = 'rgba(143,152,196,.65)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText('SEM TRAJETO AINDA', w / 2, h / 2 - 6);
      ctx.font = '500 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = 'rgba(143,152,196,.5)';
      ctx.fillText('o desenho aparece ao iniciar a viagem', w / 2, h / 2 + 12);
      return;
    }

    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLon = Infinity;
    let maxLon = -Infinity;
    for (const p of pts) {
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
      if (p.lon < minLon) minLon = p.lon;
      if (p.lon > maxLon) maxLon = p.lon;
    }

    const midLat = (minLat + maxLat) / 2;
    const kx = Math.cos(toRad(midLat)) || 1;
    const spanX = (maxLon - minLon) * kx;
    const spanY = maxLat - minLat;
    const pad = 24;
    const plot = Math.max(40, Math.min(w - pad * 2, h - pad * 2));
    const span = Math.max(spanX, spanY, 0.00045) * 1.12;
    const scale = plot / span;
    const cx = ((minLon + maxLon) / 2) * kx;
    const cy = (minLat + maxLat) / 2;
    const toX = (lon) => w / 2 + (lon * kx - cx) * scale;
    const toY = (lat) => h / 2 - (lat - cy) * scale;

    const trace = () => {
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const x = toX(pts[i].lon);
        const y = toY(pts[i].lat);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
    };

    const lineGrad = ctx.createLinearGradient(0, 0, w, 0);
    lineGrad.addColorStop(0, '#00f5ff');
    lineGrad.addColorStop(0.55, '#7b5cff');
    lineGrad.addColorStop(1, '#ff2bd6');
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    ctx.save();
    ctx.shadowColor = 'rgba(0,245,255,.7)';
    ctx.shadowBlur = 14;
    ctx.strokeStyle = lineGrad;
    ctx.lineWidth = 3.2;
    trace();
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = 'rgba(255,255,255,.5)';
    ctx.lineWidth = 1;
    trace();
    ctx.stroke();

    for (const p of pts) {
      if (!p.mark) continue;
      const x = toX(p.lon);
      const y = toY(p.lat);
      ctx.save();
      ctx.fillStyle = '#ff8a00';
      ctx.shadowColor = '#ff8a00';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    const sx = toX(pts[0].lon);
    const sy = toY(pts[0].lat);
    ctx.save();
    ctx.fillStyle = '#c6ff00';
    ctx.shadowColor = '#c6ff00';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(sx, sy, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const mp = state.maxPos;
    if (mp && Number.isFinite(mp.lat) && Number.isFinite(mp.lon)) {
      const mx = toX(mp.lon);
      const my = toY(mp.lat);
      ctx.save();
      ctx.strokeStyle = '#ff2bd6';
      ctx.fillStyle = '#ff2bd6';
      ctx.shadowColor = '#ff2bd6';
      ctx.shadowBlur = 12;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(mx, my, 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(mx, my, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = '#ff7be4';
      ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const lx = Math.min(Math.max(mx + 11, 4), w - 38);
      const ly = Math.min(Math.max(my - 8, 10), h - 10);
      ctx.fillText('MÁX', lx, ly);
    }

    const last = pts[pts.length - 1];
    const nx = toX(last.lon);
    const ny = toY(last.lat);
    ctx.save();
    ctx.strokeStyle = 'rgba(0,245,255,.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(nx, ny, 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#00f5ff';
    ctx.shadowColor = '#00f5ff';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(nx, ny, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function serializeTrip() {
    return {
      accumulatedMs: elapsedMs(),
      movingMs: state.movingMs,
      distanceM: state.distanceM,
      maxSpeed: state.maxSpeed,
      maxPos: state.maxPos,
      maxTime: state.maxTime,
      tripStart: state.tripStart,
      track: state.track.slice(-4000),
      altitude: state.altitude,
      savedAt: Date.now(),
    };
  }

  function saveTrip() {
    if (state.mode === 'idle') {
      try { localStorage.removeItem(STORAGE_KEY); } catch (_) { /* ignore */ }
      return;
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(serializeTrip()));
      state.lastPersist = Date.now();
    } catch (_) { /* ignore */ }
  }

  function restoreTrip() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      const d = JSON.parse(raw);
      if (!d || typeof d !== 'object') return false;
      state.accumulatedMs = Number.isFinite(d.accumulatedMs) ? d.accumulatedMs : 0;
      state.movingMs = Number.isFinite(d.movingMs) ? d.movingMs : 0;
      state.distanceM = Number.isFinite(d.distanceM) ? d.distanceM : 0;
      state.maxSpeed = Number.isFinite(d.maxSpeed) ? d.maxSpeed : 0;
      state.maxPos = d.maxPos && Number.isFinite(d.maxPos.lat) && Number.isFinite(d.maxPos.lon) ? d.maxPos : null;
      state.maxTime = Number.isFinite(d.maxTime) ? d.maxTime : 0;
      state.tripStart = Number.isFinite(d.tripStart) ? d.tripStart : 0;
      state.track = Array.isArray(d.track)
        ? d.track.filter((p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lon))
        : [];
      state.altitude = Object.assign(
        { min: null, max: null, up: 0, down: 0, last: null },
        d.altitude && typeof d.altitude === 'object' ? d.altitude : {}
      );
      const meaningful =
        state.distanceM > 0 ||
        state.accumulatedMs > 500 ||
        state.track.length > 0 ||
        state.maxSpeed > 0;
      if (!meaningful) return false;
      state.mode = 'paused';
      state.lastResume = 0;
      return true;
    } catch (_) {
      return false;
    }
  }

  async function copyRecord() {
    if (!state.maxPos) return;
    const text = `${state.maxPos.lat.toFixed(6)}, ${state.maxPos.lon.toFixed(6)}`;
    try {
      await navigator.clipboard.writeText(text);
      showToast('Coordenadas copiadas');
    } catch (_) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        showToast('Coordenadas copiadas');
      } catch (_e) {
        showToast(text, 3600);
      }
      ta.remove();
    }
  }

  function exportCsv() {
    if (!state.track.length) {
      showToast('Nenhum ponto para exportar ainda');
      return;
    }
    const start = state.tripStart || state.track[0].t;
    const lines = ['tempo_s;latitude;longitude;altitude_m;precisao_m;velocidade_kmh;ponto_manual'];
    for (const p of state.track) {
      const tsec = ((p.t - start) / 1000).toFixed(1).replace('.', ',');
      const alt = Number.isFinite(p.alt) ? String(Math.round(p.alt)) : '';
      const kmh = Number.isFinite(p.kmh) ? String(p.kmh).replace('.', ',') : '';
      lines.push(
        [
          tsec,
          p.lat.toFixed(7),
          p.lon.toFixed(7),
          alt,
          Math.round(p.acc || 0),
          kmh,
          p.mark ? 'sim' : '',
        ].join(';')
      );
    }
    const blob = new Blob([`\ufeff${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
    const a = document.createElement('a');
    a.href = url;
    a.download = `veloff-trajeto-${stamp}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast('CSV exportado');
  }

  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
      else await document.exitFullscreen();
    } catch (_) {
      showToast('Tela cheia indisponível neste navegador');
    }
  }

  function bindEvents() {
    el.startBtn.addEventListener('click', handleStartClick);
    el.markBtn.addEventListener('click', markPoint);
    el.resetBtn.addEventListener('click', resetTrip);
    el.copyRecordBtn.addEventListener('click', copyRecord);
    el.exportBtn.addEventListener('click', exportCsv);
    el.fullscreenBtn.addEventListener('click', toggleFullscreen);

    el.installBtn.addEventListener('click', async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      try { await deferredPrompt.userChoice; } catch (_) { /* ignore */ }
      deferredPrompt = null;
      el.installBtn.classList.add('hidden');
    });

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredPrompt = e;
      el.installBtn.classList.remove('hidden');
    });

    window.addEventListener('appinstalled', () => {
      deferredPrompt = null;
      el.installBtn.classList.add('hidden');
      showToast('Aplicativo instalado');
    });

    window.addEventListener('online', updateNet);
    window.addEventListener('offline', updateNet);
    window.addEventListener('pagehide', saveTrip);

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && state.mode === 'running') acquireWakeLock();
    });

    const redraw = () => {
      drawSpark();
      drawRoute();
    };
    window.addEventListener('resize', redraw);
    if ('ResizeObserver' in window) {
      const ro = new ResizeObserver(redraw);
      ro.observe(el.spark);
      ro.observe(el.route);
    }
  }

  function init() {
    buildTicks();
    bindEvents();
    updateNet();
    updateCompass();
    renderSpeed(0);

    const restored = restoreTrip();
    updateModeUI();
    updateStats();
    updatePeakMarker();
    updateRecordUI();
    drawRoute();
    drawSpark();

    if (restored) showToast('Viagem anterior restaurada — toque em RETOMAR', 3400);

    startWatch();

    setInterval(() => {
      if (!document.hidden) {
        if (state.mode === 'running') {
          updateStats();
          if (Date.now() - state.lastPersist > 3000) saveTrip();
        }
        drawSpark();
      }
    }, 250);

    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => {});
      });
    }
  }

  init();
})();
