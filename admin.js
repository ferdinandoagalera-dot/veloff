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
    if (!res.ok) throw new Error(data.error || 'Não foi possível entrar');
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

async function refreshBoard() {
  if (liveBusy) return;
  liveBusy = true;
  try {
    const board = await api('/board');
    renderBoard(board);
    $('liveInfo').textContent = `Atualizado às ${fmtTime(board.now)} · a cada 3 segundos`;
  } catch (err) {
    if (sessionStorage.getItem(TOKEN_KEY)) $('liveInfo').textContent = `Falha ao atualizar: ${err.message}`;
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
        </div>
      </article>`;
  }).join('');
}

// Modal com o player do canal da OpenVibe (somente leitura).
function openWatch(plate) {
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
      <div id="watchBody" style="margin-top:12px" class="muted">Carregando…</div>
    </div>`;
  modal.addEventListener('click', (e) => {
    if (e.target === modal || e.target.closest('[data-watch-close]')) modal.remove();
  });
  document.body.appendChild(modal);
  api(`/watch/${encodeURIComponent(plate)}`)
    .then((data) => {
      const body = document.getElementById('watchBody');
      if (!body) return;
      if (data.embedUrl) {
        // O OpenVibe não permite exibir a página do canal dentro de outro site (X-Frame-Options), então abre em outra aba.
        body.innerHTML = `
          <p>A transmissão está ao vivo na OpenVibe.</p>
          <a class="ghost small" href="${esc(data.embedUrl)}" target="_blank" rel="noopener" style="display:inline-block;padding:10px 14px">▶ Abrir o vídeo no OpenVibe (@${esc(data.channel || '')})</a>
          <div style="margin-top:8px;font-size:12px">O OpenVibe não deixa mostrar o vídeo dentro deste painel; o link abre o canal em nova aba.</div>`;
      } else if (!data.live) {
        body.innerHTML = `A placa não está ao vivo na OpenVibe agora.${data.channel ? ` Último canal: <a href="https://openvibe.live/@${esc(data.channel)}" target="_blank" rel="noopener">@${esc(data.channel)}</a>.` : ''}`;
      } else {
        body.innerHTML = `Ao vivo, mas o canal não foi identificado na resposta da OpenVibe.<br><span style="font-size:12px">Campos recebidos: ${(data.fields || []).map(esc).join(', ') || 'nenhum'}</span>`;
      }
    })
    .catch((err) => {
      const body = document.getElementById('watchBody');
      if (body) body.textContent = err.message;
    });
}

$('liveGrid').addEventListener('click', (e) => {
  const watch = e.target.closest('[data-watch]');
  if (watch) return openWatch(watch.dataset.watch);
  const btn = e.target.closest('[data-open-trip]');
  if (!btn) return;
  document.querySelector('nav [data-tab="trips"]').click();
  openTrip(btn.dataset.openTrip);
});

/* ---------- Frota ---------- */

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
        <td class="muted">${v.hasOpenvibeToken ? `hbt_…${esc(v.openvibeTokenTail)}` : '—'}</td>
        <td class="muted">${fmtDate(v.updatedAt)}</td>
        <td class="row" style="justify-content:flex-end">
          <button class="ghost small" type="button" data-edit="${esc(v.plate)}">Editar</button>
          <button class="danger small" type="button" data-del="${esc(v.plate)}">Remover</button>
        </td>
      </tr>`).join('')
    : '<tr><td colspan="5" class="muted">Nenhum veículo cadastrado.</td></tr>';
}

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
