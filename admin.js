// Painel admin da frota (VELOFF). Usa apenas /api/admin/* com token de sessão.
const APP_BASE = location.pathname === '/veloff' || location.pathname.startsWith('/veloff/') ? '/veloff' : '';
const TOKEN_KEY = 'veloff.admin.token';
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = (ms) => (ms ? new Date(ms).toLocaleString('pt-BR') : '—');
const fmtTime = (ms) => (ms ? new Date(ms).toLocaleTimeString('pt-BR') : '—');
const fmtDur = (ms) => {
  const s = Math.floor((ms || 0) / 1000);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
};
const fmtKm = (m) => (m >= 1000 ? `${(m / 1000).toFixed(2).replace('.', ',')} km` : `${Math.round(m || 0)} m`);
const fmtKmh = (v) => `${Math.round(v || 0)} km/h`;
const fmtPlate = (p) => (p && p.length === 7 ? `${p.slice(0, 3)}-${p.slice(3)}` : p || '—');

const STATUS = {
  transmitting: ['b-transmitting', 'TRANSMITINDO'],
  paused: ['b-paused', 'PAUSADO'],
  'no-signal': ['b-no-signal', 'SEM SINAL'],
  offline: ['b-offline', 'OFFLINE'],
  video: ['b-transmitting', 'VÍDEO AO VIVO'],
};

async function api(path, { method = 'GET', body } = {}) {
  const token = sessionStorage.getItem(TOKEN_KEY);
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${APP_BASE}/api/admin${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    sessionStorage.removeItem(TOKEN_KEY);
    showLogin(data.error || 'Entre de novo');
    throw new Error(data.error || 'Sessão expirada');
  }
  if (!res.ok) throw new Error(data.error || `Erro ${res.status}`);
  return data;
}

/* ---------- Sessão ---------- */

function showLogin(message = '') {
  stopLive();
  $('app').classList.add('hidden');
  $('login').classList.remove('hidden');
  $('loginErr').textContent = message;
}

function showApp(username) {
  $('login').classList.add('hidden');
  $('app').classList.remove('hidden');
  $('whoami').textContent = username;
  startLive();
  loadFleet();
  loadTrips();
}

$('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('loginErr').textContent = '';
  try {
    const res = await fetch(`${APP_BASE}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: $('loginUser').value, password: $('loginPass').value }),
      cache: 'no-store',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Não deu para entrar. Confira o usuário e a senha.');
    sessionStorage.setItem(TOKEN_KEY, data.token);
    $('loginPass').value = '';
    showApp(data.username);
  } catch (err) {
    $('loginErr').textContent = err.message;
  }
});

$('logoutBtn').addEventListener('click', async () => {
  try { await api('/logout', { method: 'POST' }); } catch { /* sessão já encerrada */ }
  sessionStorage.removeItem(TOKEN_KEY);
  showLogin('Você saiu.');
});

/* ---------- Abas ---------- */

document.querySelectorAll('nav [data-tab]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('nav [data-tab]').forEach((b) => b.classList.toggle('on', b === btn));
    for (const tab of ['live', 'fleet', 'trips']) {
      $(`tab-${tab}`).classList.toggle('hidden', tab !== btn.dataset.tab);
    }
    if (btn.dataset.tab === 'fleet') loadFleet();
    if (btn.dataset.tab === 'trips') loadTrips();
  });
});

/* ---------- Ao vivo ---------- */

let liveTimer = null;
let liveBusy = false;

function startLive() {
  stopLive();
  refreshBoard();
  liveTimer = setInterval(refreshBoard, 3000);
}

function stopLive() {
  if (liveTimer) clearInterval(liveTimer);
  liveTimer = null;
}

// Aviso sonoro quando uma viatura começa a transmitir. O áudio é liberado no primeiro clique na página.
let alertCtx = null;
let knownLive = null; // placas transmitindo na leitura anterior (null = primeira leitura, sem aviso)
function unlockAlertAudio() {
  alertCtx ??= new (window.AudioContext || window.webkitAudioContext)();
  alertCtx.resume?.();
}
document.addEventListener('click', unlockAlertAudio, { capture: true });
function playStartChime() {
  if (!alertCtx) return;
  const t = alertCtx.currentTime;
  [880, 1320, 1760].forEach((freq, i) => {
    const start = t + i * 0.18;
    const osc = alertCtx.createOscillator();
    const gain = alertCtx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.25, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.35);
    osc.connect(gain).connect(alertCtx.destination);
    osc.start(start);
    osc.stop(start + 0.4);
  });
}
function transmittingPlates(board) {
  return new Set((board.vehicles || [])
    .filter((v) => v.video || v.status === 'transmitting' || v.status === 'video')
    .map((v) => v.plate));
}

async function refreshBoard() {
  if (liveBusy) return;
  liveBusy = true;
  try {
    const board = await api('/board');
    renderBoard(board);
    const now = transmittingPlates(board);
    const started = knownLive ? [...now].filter((p) => !knownLive.has(p)) : [];
    knownLive = now;
    if (started.length) playStartChime();
    $('liveInfo').textContent = `Atualizado às ${fmtTime(board.now)} · a cada 3 segundos`
      + (started.length ? ` · começou a transmitir: ${started.map(fmtPlate).join(', ')}` : '');
  } catch (err) {
    if (sessionStorage.getItem(TOKEN_KEY)) $('liveInfo').textContent = `Não consegui atualizar agora: ${err.message}`;
  } finally {
    liveBusy = false;
  }
}

function renderBoard(board) {
  const list = board.vehicles || [];
  $('liveEmpty').classList.toggle('hidden', list.length > 0);
  $('liveGrid').innerHTML = list.map((v) => {
    const [cls, label] = v.registered === false ? ['b-unreg', 'NÃO CADASTRADA'] : STATUS[v.status] || STATUS.offline;
    const live = v.live;
    const speed = live ? Math.round(live.speedKmh || 0) : null;
    const where = live?.city ? esc(live.city) : live && live.lat != null ? `${live.lat.toFixed(4)}, ${live.lon.toFixed(4)}` : '—';
    return `
      <article class="card" data-plate="${esc(v.plate)}">
        <div class="row" style="justify-content:space-between">
          <span class="plate">${esc(fmtPlate(v.plate))}</span>
          <span class="badge ${cls}">${label}</span>
        </div>
        <div class="muted" style="margin-top:4px">${esc(v.name || '')}${v.driverName ? ` · ${esc(v.driverName)}` : ''}</div>
        <div class="speed">${speed == null ? '—' : speed}<span style="font-size:14px;color:var(--muted)"> km/h</span></div>
        <div class="kv">
          <div><b>Distância</b>${live ? fmtKm(live.distanceM) : '—'}</div>
          <div><b>Tempo</b>${live ? fmtDur(live.elapsedMs) : '—'}</div>
          <div><b>Local</b>${where}</div>
          <div><b>Último sinal</b>${live ? fmtTime(live.updatedAt) : fmtDate(v.lastSeen)}</div>
        </div>
        <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap">
          ${v.video || v.status === 'transmitting' ? `<button class="ghost small" type="button" data-watch="${esc(v.plate)}">▶ Ver vídeo</button>` : ''}
          ${v.tripId ? `<button class="ghost small" type="button" data-open-trip="${esc(v.tripId)}">Ver trajeto atual</button>` : ''}
          <button class="ghost small" type="button" data-recordings="${esc(v.plate)}">Gravações</button>
        </div>
      </article>`;
  }).join('');
}

// --- Visualização ao vivo dentro do admin ---
// WebRTC pelo SFU da OpenVibe. O navegador só fala com este servidor (SSE + POST); o servidor fala com a OpenVibe.
const MEDIASOUP_MODULE = `${APP_BASE}/vendor/mediasoup/mediasoup-client.js`;
let mediasoupModule = null;
let viewer = null; // só uma visualização por vez

function setWatchStatus(text, tone = '') {
  const s = document.getElementById('watchStatus');
  if (s) { s.textContent = text; s.dataset.tone = tone; }
}

// Encerra a visualização atual (troca de placa, fechar o modal, erro definitivo).
function stopViewer() {
  const v = viewer;
  viewer = null;
  if (!v) return;
  v.stopped = true;
  v.abort?.abort();
  try { v.transport?.close(); } catch { /* ignore */ }
  const video = document.getElementById('watchVideo');
  if (video) { video.pause(); video.srcObject = null; }
}

function retryViewer(v, why) {
  if (v.stopped) return;
  v.abort?.abort();
  try { v.transport?.close(); } catch { /* ignore */ }
  v.attempts = (v.attempts || 0) + 1;
  if (v.attempts > 4) {
    setWatchStatus(`${why}. Não consegui reconectar: toque em "Tentar de novo".`, 'err');
    return;
  }
  setWatchStatus(`${why}. Reconectando (${v.attempts}/4)…`, 'warn');
  setTimeout(() => { if (!v.stopped) runViewer(v); }, 3000 * v.attempts);
}

async function sendViewer(v, msg) {
  try {
    await api(`/view/${encodeURIComponent(v.plate)}/send`, { method: 'POST', body: msg });
  } catch (err) {
    if (!v.stopped) setWatchStatus(`A conexão do vídeo falhou: ${err.message}`, 'err');
  }
}

// Trata uma mensagem de sinalização do protocolo do /ws/broadcast (role=viewer).
async function handleViewerMsg(v, msg, video) {
  switch (msg.type) {
    case 'welcome':
      setWatchStatus('Conectado. Aguardando o vídeo…');
      return sendViewer(v, { type: 'watch' });
    case 'broadcaster-ready':
      return sendViewer(v, { type: 'watch' });
    case 'watch-queued':
      return setWatchStatus('A transmissão está iniciando…', 'warn');
    case 'sfu-source-unavailable':
      return setWatchStatus(`Transmissão indisponível agora${msg.reason ? `: ${msg.reason}` : ''}.`, 'warn');
    case 'sfu-viewer-ready':
      if (!v.device.loaded) await v.device.load({ routerRtpCapabilities: msg.rtpCapabilities });
      v.producers = msg.producers || [];
      return sendViewer(v, { type: 'sfu-viewer-create-transport' });
    case 'sfu-viewer-transport-created': {
      v.transportId = msg.id;
      v.transport = v.device.createRecvTransport({
        id: msg.id,
        iceParameters: msg.iceParameters,
        iceCandidates: msg.iceCandidates,
        dtlsParameters: msg.dtlsParameters,
        iceServers: msg.iceServers,
      });
      v.transport.on('connect', ({ dtlsParameters }, callback, errback) => {
        v.connectCb = { callback, errback };
        sendViewer(v, { type: 'sfu-viewer-connect-transport', transportId: msg.id, dtlsParameters });
      });
      v.transport.on('connectionstatechange', (state) => {
        if (state === 'failed') retryViewer(v, 'A conexão de vídeo caiu');
      });
      // Pede as faixas ao SFU logo após criar o transporte (mensagem C→S documentada). O connect do transporte
      // dispara quando o consumer chega; sem este pedido a conexão nunca avançava além de "Conectado".
      if (!v.producers.length) return setWatchStatus('A transmissão não tem faixas de áudio/vídeo.', 'warn');
      for (const p of v.producers) {
        await sendViewer(v, {
          type: 'sfu-viewer-consume',
          transportId: msg.id,
          producerId: p.id ?? p.producerId,
          rtpCapabilities: v.device.rtpCapabilities,
        });
      }
      return setWatchStatus('Recebendo o vídeo…');
    }
    case 'sfu-viewer-transport-connected':
      v.connectCb?.callback();
      v.connectCb = null;
      return;
    case 'sfu-viewer-consumed': {
      // Não aguarda aqui: transport.consume() espera a conexão, cuja confirmação chega pelo mesmo loop de leitura.
      const media = { id: msg.id, producerId: msg.producerId, kind: msg.kind, rtpParameters: msg.rtpParameters };
      v.consumers = (v.consumers || 0) + 1;
      v.transport.consume(media).then((consumer) => {
        if (v.stopped) return;
        v.stream.addTrack(consumer.track);
        v.attempts = 0;
        setWatchStatus('Ao vivo', 'ok');
        video.play().catch(() => setWatchStatus('Ao vivo. Toque no vídeo para ouvir o som.', 'warn'));
      }).catch((err) => {
        if (!v.stopped) setWatchStatus(`A conexão do vídeo não respondeu: ${err.message}`, 'err');
      });
      return;
    }
    default:
      return;
  }
}

// Uma tentativa de visualização: abre o SSE, roteia a sinalização e reconecta se a conexão cair.
async function runViewer(v) {
  mediasoupModule ??= await import(MEDIASOUP_MODULE);
  const video = document.getElementById('watchVideo');
  if (!video || v.stopped) return;
  v.abort = new AbortController();
  v.device = new mediasoupModule.Device();
  v.stream = new MediaStream();
  v.producers = [];
  video.srcObject = v.stream;

  let res;
  try {
    res = await fetch(`${APP_BASE}/api/admin/view/${encodeURIComponent(v.plate)}/events`, {
      headers: { Authorization: `Bearer ${sessionStorage.getItem(TOKEN_KEY)}` },
      cache: 'no-store',
      signal: v.abort.signal,
    });
  } catch (err) {
    if (!v.stopped) retryViewer(v, `Sem conexão com o servidor. Tentando de novo…`);
    return;
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    if (!v.stopped) setWatchStatus(data.error || `Não consegui abrir o vídeo (erro ${res.status}).`, res.status === 409 ? 'off' : 'err');
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let closedCode = null;
  try {
    while (!v.stopped) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let end;
      while ((end = buffer.indexOf('\n\n')) !== -1) {
        const chunk = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        const line = chunk.split('\n').find((l) => l.startsWith('data: '));
        if (!line) continue; // comentários de keepalive
        let msg;
        try { msg = JSON.parse(line.slice(6)); } catch { continue; }
        if (msg.type === 'upstream-closed') closedCode = msg.code;
        await handleViewerMsg(v, msg, video);
      }
    }
  } catch (err) {
    if (v.stopped) return;
    closedCode ??= 'rede';
  }
  if (v.stopped) return;
  if (closedCode === 4004) {
    stopViewer();
    setWatchStatus('A transmissão saiu do ar.', 'off');
    return;
  }
  retryViewer(v, 'A conexão com a transmissão foi interrompida');
}

async function startViewer(plate) {
  stopViewer();
  setWatchStatus('Conectando…');
  viewer = { plate, stopped: false, attempts: 0 };
  runViewer(viewer);
}

// Modal com o vídeo ao vivo da placa (somente leitura). Troca de placa encerra a conexão anterior antes.
function openWatch(plate) {
  stopViewer();
  document.getElementById('watchModal')?.remove();
  const modal = document.createElement('div');
  modal.id = 'watchModal';
  modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.82);display:flex;align-items:center;justify-content:center;z-index:50;padding:16px';
  modal.innerHTML = `
    <div class="card" style="width:min(960px,100%)">
      <div class="row" style="justify-content:space-between">
        <b>${esc(fmtPlate(plate))} · vídeo ao vivo</b>
        <button class="ghost small" type="button" data-watch-close>Fechar</button>
      </div>
      <video id="watchVideo" controls playsinline autoplay style="margin-top:12px;width:100%;aspect-ratio:16/9;background:#000;border-radius:10px"></video>
      <div id="watchStatus" class="muted" style="margin-top:8px">Verificando a transmissão…</div>
      <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap">
        <button class="ghost small" type="button" data-watch-retry>Tentar de novo</button>
        <a id="watchOpenLink" class="ghost small" target="_blank" rel="noopener" hidden>Abrir no OpenVibe</a>
      </div>
    </div>`;
  modal.addEventListener('click', (e) => {
    if (e.target === modal || e.target.closest('[data-watch-close]')) {
      stopViewer();
      modal.remove();
    } else if (e.target.closest('[data-watch-retry]')) {
      startViewer(plate);
    }
  });
  document.body.appendChild(modal);
  api(`/watch/${encodeURIComponent(plate)}`)
    .then((data) => {
      if (!document.getElementById('watchModal')) return;
      if (data.channel) {
        const link = document.getElementById('watchOpenLink');
        link.href = `https://openvibe.live/@${encodeURIComponent(data.channel)}`;
        link.textContent = `Abrir no OpenVibe (@${data.channel})`;
        link.hidden = false;
      }
      if (!data.live) {
        setWatchStatus('A placa não está ao vivo na OpenVibe agora.', 'off');
        return;
      }
      startViewer(plate);
    })
    .catch((err) => setWatchStatus(err.message, 'err'));
}

$('liveGrid').addEventListener('click', (e) => {
  const watch = e.target.closest('[data-watch]');
  if (watch) return openWatch(watch.dataset.watch);
  const rec = e.target.closest('[data-recordings]');
  if (rec) {
    // Gravações do veículo: abre a aba Trajetos já filtrada pela placa.
    document.querySelector('nav [data-tab="trips"]').click();
    (async () => {
      if (!fleetCache.length) await loadFleet();
      $('tripPlate').value = rec.dataset.recordings;
      loadTrips();
    })();
    return;
  }
  const btn = e.target.closest('[data-open-trip]');
  if (!btn) return;
  document.querySelector('nav [data-tab="trips"]').click();
  openTrip(btn.dataset.openTrip);
});

/* ---------- Veículos ---------- */

let fleetCache = [];

async function loadFleet() {
  try {
    const data = await api('/vehicles');
    fleetCache = data.vehicles || [];
    renderFleet();
    fillPlateFilter();
  } catch (err) {
    $('fleetErr').textContent = err.message;
  }
}

function renderFleet() {
  $('fleetBody').innerHTML = fleetCache.length
    ? fleetCache.map((v) => `
      <tr>
        <td class="plate" style="font-size:14px">${esc(fmtPlate(v.plate))}</td>
        <td>${esc(v.name)}</td>
        <td class="muted">${esc(v.notes)}</td>
        <td class="muted">${esc(RECORD_LABEL[v.recordMode] || RECORD_LABEL.destino)}</td>
        <td class="muted">${v.hasOpenvibeToken ? `hbt_…${esc(v.openvibeTokenTail)}` : '—'}</td>
        <td class="muted">${fmtDate(v.updatedAt)}</td>
        <td class="row" style="justify-content:flex-end">
          <button class="ghost small" type="button" data-edit="${esc(v.plate)}">Editar</button>
          <button class="danger small" type="button" data-del="${esc(v.plate)}">Remover</button>
        </td>
      </tr>`).join('')
    : '<tr><td colspan="7" class="muted">Nenhum veículo cadastrado.</td></tr>';
}

// Texto do modo de gravação (espelha RECORD_MODES do servidor).
const RECORD_LABEL = {
  destino: 'Com destino',
  velocidade: 'Ao passar de 5 km/h',
  sempre: 'Sempre',
  desligada: 'Desligada',
};

$('fPlate').addEventListener('input', () => {
  $('fPlate').value = $('fPlate').value.toUpperCase().replace(/[^A-Z0-9]/g, '');
});
$('fName').addEventListener('input', () => {
  $('fName').value = $('fName').value.toUpperCase();
});

$('fleetForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('fleetErr').textContent = '';
  try {
    await api('/vehicles', {
      method: 'POST',
      body: {
        plate: $('fPlate').value,
        name: $('fName').value,
        notes: $('fNotes').value,
        recordMode: $('fRecord').value,
        openvibeToken: $('fToken').value,
      },
    });
    $('fleetForm').reset();
    await loadFleet();
  } catch (err) {
    $('fleetErr').textContent = err.message;
  }
});

$('fleetBody').addEventListener('click', async (e) => {
  const edit = e.target.closest('[data-edit]');
  const del = e.target.closest('[data-del]');
  if (edit) {
    const v = fleetCache.find((x) => x.plate === edit.dataset.edit);
    if (!v) return;
    $('fPlate').value = v.plate;
    $('fName').value = v.name;
    $('fNotes').value = v.notes;
    $('fRecord').value = v.recordMode || 'destino';
    $('fToken').value = '';
    $('fToken').placeholder = v.hasOpenvibeToken ? `Atual: hbt_…${v.openvibeTokenTail} (deixe vazio para manter)` : 'hbt_… (opcional)';
    $('fName').focus();
  }
  if (del) {
    const plate = del.dataset.del;
    if (!window.confirm(`Remover o veículo ${fmtPlate(plate)} do cadastro? Os trajetos continuam salvos.`)) return;
    try {
      await api(`/vehicles/${encodeURIComponent(plate)}`, { method: 'DELETE' });
      await loadFleet();
    } catch (err) {
      $('fleetErr').textContent = err.message;
    }
  }
});

function fillPlateFilter() {
  const current = $('tripPlate').value;
  $('tripPlate').innerHTML = '<option value="">Todas as placas</option>'
    + fleetCache.map((v) => `<option value="${esc(v.plate)}">${esc(fmtPlate(v.plate))}${v.name ? ` — ${esc(v.name)}` : ''}</option>`).join('');
  $('tripPlate').value = current;
}

/* ---------- Trajetos ---------- */

let tripsCache = [];

async function loadTrips() {
  const plate = $('tripPlate').value;
  try {
    const data = await api(`/trips${plate ? `?plate=${encodeURIComponent(plate)}` : ''}`);
    tripsCache = data.trips || [];
    $('tripsBody').innerHTML = tripsCache.map((t) => `
      <tr class="click" data-trip="${esc(t.id)}">
        <td>${fmtDate(t.startedAt)}</td>
        <td class="plate" style="font-size:13px">${esc(fmtPlate(t.plate))}</td>
        <td>${esc(t.driverName || '—')}</td>
        <td>${esc(t.name)}</td>
        <td>${fmtKm(t.distanceM)}</td>
        <td>${fmtKmh(t.maxSpeedKmh)}</td>
        <td class="muted">${t.status === 'finished' ? 'Finalizado' : t.status === 'paused' ? 'Pausado' : 'Em andamento'}</td>
      </tr>`).join('');
    $('tripsEmpty').classList.toggle('hidden', tripsCache.length > 0);
  } catch (err) {
    $('tripsEmpty').textContent = err.message;
    $('tripsEmpty').classList.remove('hidden');
  }
  loadRecordings(plate);
}

/* ---------- Gravações (OpenVibe) ---------- */

let recCache = { plate: '', vods: [], galleryUrl: '' };

function fmtDur2(s) {
  const n = Math.round(Number(s) || 0);
  const h = Math.floor(n / 3600);
  const m = Math.floor((n % 3600) / 60);
  const sec = String(n % 60).padStart(2, '0');
  return h ? `${h}h ${String(m).padStart(2, '0')}min` : `${m}:${sec}`;
}

function recCard(v) {
  const ready = Boolean(v.playbackUrl);
  return `
    <article class="rec-card">
      <div class="rec-thumb">${v.thumbnail ? `<img src="${esc(v.thumbnail)}" alt="" loading="lazy">` : '<span>sem miniatura</span>'}</div>
      <div class="rec-body">
        <b>${esc(v.title)}</b>
        <span class="muted">${fmtDate(v.createdAt)} · ${fmtDur2(v.durationS)}</span>
        <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:6px">
          ${ready
            ? `<a class="ghost small" href="${esc(v.playbackUrl)}" target="_blank" rel="noopener">▶ Assistir</a>`
            : `<span class="muted">${v.status === 'ready' ? '' : 'Ainda processando na OpenVibe'}</span>`}
          ${recCache.galleryUrl ? `<a class="ghost small" href="${esc(recCache.galleryUrl)}" target="_blank" rel="noopener">Galeria OpenVibe</a>` : ''}
        </div>
      </div>
    </article>`;
}

async function loadRecordings(plate) {
  const list = $('recList');
  const info = $('recInfo');
  const gallery = $('galleryLink');
  if (!plate) {
    recCache = { plate: '', vods: [], galleryUrl: '' };
    list.innerHTML = '';
    info.textContent = 'Escolha uma placa para ver as gravações do veículo.';
    info.classList.remove('err');
    gallery.hidden = true;
    return;
  }
  info.textContent = 'Carregando gravações…';
  info.classList.remove('err');
  try {
    const data = await api(`/recordings?plate=${encodeURIComponent(plate)}`);
    recCache = { plate, vods: data.vods || [], galleryUrl: data.galleryUrl || '' };
    gallery.href = recCache.galleryUrl;
    gallery.hidden = false;
    info.textContent = recCache.vods.length
      ? `${recCache.vods.length} gravação(ões) da conta OpenVibe deste veículo, pelo horário dos trajetos.`
      : 'Nenhuma gravação salva na OpenVibe ainda.';
    list.innerHTML = recCache.vods.map(recCard).join('');
  } catch (err) {
    list.innerHTML = '';
    info.textContent = err.message;
    info.classList.add('err');
    gallery.hidden = true;
  }
}

$('tripPlate').addEventListener('change', loadTrips);

$('tripsBody').addEventListener('click', (e) => {
  const row = e.target.closest('[data-trip]');
  if (row) openTrip(row.dataset.trip);
});

$('backTrips').addEventListener('click', () => {
  $('tripDetail').classList.add('hidden');
  $('tripsList').classList.remove('hidden');
});

function stat(label, value) {
  return `<div class="stat"><b>${label}</b><span>${value}</span></div>`;
}

function describeEvent(ev) {
  const d = ev.data || {};
  if (ev.type === 'speed_alert') return `Excesso: ${d.speedKmh ?? '—'} km/h (limite ${d.limit ?? '—'})`;
  return Object.keys(d).length ? esc(JSON.stringify(d)).slice(0, 160) : '';
}

async function openTrip(id) {
  try {
    const data = await api(`/trips/${encodeURIComponent(id)}`);
    const t = data.trip;
    $('tripsList').classList.add('hidden');
    $('tripDetail').classList.remove('hidden');
    $('detailTitle').textContent = `${fmtPlate(t.plate)} · ${t.driverName || 'motorista não informado'} · ${t.name}`;
    $('detailStats').innerHTML = [
      stat('Início', fmtDate(t.startedAt)),
      stat('Fim', t.endedAt ? fmtDate(t.endedAt) : 'em andamento'),
      stat('Distância', fmtKm(t.distanceM)),
      stat('Tempo total', fmtDur(t.elapsedMs)),
      stat('Em movimento', fmtDur(t.movingMs)),
      stat('Velocidade máx.', fmtKmh(t.maxSpeedKmh)),
      stat('Destino', esc(t.destinationName || '—')),
      stat('Pontos GPS', (t.points || []).length),
    ].join('');
    drawRoute(t.points || [], (t.route && t.route.points) || []);
    const events = t.events || [];
    $('eventsBody').innerHTML = events.map((ev) => `
      <tr><td>${fmtTime(ev.t)}</td><td>${esc(ev.type)}</td><td class="muted">${describeEvent(ev)}</td></tr>`).join('');
    $('eventsEmpty').classList.toggle('hidden', events.length > 0);
    // Gravações que cobrem este trajeto (a conta é compartilhada, então filtra pelo horário e pela placa).
    if (t.plate && recCache.plate !== t.plate) await loadRecordings(t.plate);
    const mine = recCache.plate === t.plate ? recCache.vods.filter((v) => (v.tripIds || []).includes(t.id)) : [];
    $('detailRec').innerHTML = mine.map(recCard).join('');
    $('detailRecEmpty').classList.toggle('hidden', mine.length > 0);
  } catch (err) {
    window.alert(err.message);
  }
}

function drawRoute(points, planned) {
  const svg = $('routeSvg');
  const pts = points.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon));
  if (pts.length < 2) {
    svg.innerHTML = '<text x="300" y="150" text-anchor="middle" fill="#8c96c4" font-size="14">Sem traçado GPS suficiente neste trajeto.</text>';
    return;
  }
  const all = [...pts.map((p) => [p.lat, p.lon]), ...planned];
  const lat0 = all.reduce((s, p) => s + p[0], 0) / all.length;
  const kx = Math.cos((lat0 * Math.PI) / 180);
  const xs = all.map((p) => p[1] * kx);
  const ys = all.map((p) => p[0]);
  const minX = Math.min(...xs); const maxX = Math.max(...xs);
  const minY = Math.min(...ys); const maxY = Math.max(...ys);
  const pad = 20;
  const scale = Math.min((600 - pad * 2) / (maxX - minX || 1), (300 - pad * 2) / (maxY - minY || 1));
  const offX = (600 - (maxX - minX) * scale) / 2;
  const offY = (300 - (maxY - minY) * scale) / 2;
  const proj = (lat, lon) => [offX + (lon * kx - minX) * scale, 300 - (offY + (lat - minY) * scale)];
  const line = (arr) => arr.map(([la, lo]) => proj(la, lo).map((n) => n.toFixed(1)).join(',')).join(' ');
  const real = pts.map((p) => [p.lat, p.lon]);
  const start = real[0];
  const end = real[real.length - 1];
  const [sx, sy] = proj(...start);
  const [ex, ey] = proj(...end);
  svg.innerHTML = `
    ${planned.length > 1 ? `<polyline points="${line(planned)}" fill="none" stroke="#8c96c4" stroke-width="2" stroke-dasharray="6 6" opacity=".7"/>` : ''}
    <polyline points="${line(real)}" fill="none" stroke="#00f5ff" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="6" fill="#2dffb3"/>
    <circle cx="${ex.toFixed(1)}" cy="${ey.toFixed(1)}" r="6" fill="#ff2bd6"/>`;
}

/* ---------- Inicialização ---------- */

// Versão publicada (gravada pelo deploy.ps1). Sem o arquivo, é ambiente de desenvolvimento.
fetch(`${APP_BASE}/build.json`, { cache: 'no-store' })
  .then((r) => (r.ok ? r.json() : null))
  .then((b) => {
    $('buildInfo').textContent = b
      ? `Versão: commit ${b.commit}${b.uncommitted ? ' (com alterações não commitadas)' : ''} · publicada em ${b.deployedAt}`
      : 'Versão: desenvolvimento';
  })
  .catch(() => { $('buildInfo').textContent = 'Versão: desconhecida'; });

if (sessionStorage.getItem(TOKEN_KEY)) {
  api('/me')
    .then((me) => showApp(me.username))
    .catch(() => showLogin());
} else {
  showLogin();
}
