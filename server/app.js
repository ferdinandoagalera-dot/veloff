import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { openDb, RECORD_MODES, RECORD_START_KMH } from './db.js';
import { createGeo } from './geo.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(HERE, '..');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

const BLOCKED_TOP = new Set([
  'server', 'data', 'test', 'tests', 'node_modules', '.git', '.env', 'package.json', 'package-lock.json',
]);

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function randomToken(bytes = 24) {
  return crypto.randomBytes(bytes).toString('base64url');
}

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function finite(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    ...extraHeaders,
  });
  res.end(body);
}

function sendError(res, status, message) {
  sendJson(res, status, { error: message });
}

function readBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let done = false;
    req.on('data', (chunk) => {
      if (done) return;
      total += chunk.length;
      if (total > maxBytes) {
        done = true;
        reject(httpError(413, 'Conteúdo muito grande'));
        req.resume();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!done) resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', (err) => {
      if (!done) reject(err);
    });
  });
}

async function readJson(req, maxBytes = 512 * 1024) {
  const raw = await readBody(req, maxBytes);
  if (!raw.trim()) return {};
  try {
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('not object');
    return data;
  } catch {
    throw httpError(400, 'JSON inválido');
  }
}

function sanitizeTrip(input, existing) {
  if (!input || typeof input !== 'object') throw httpError(400, 'Trajeto inválido');
  const id = String(input.id || existing?.id || '');
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(id)) throw httpError(400, 'ID do trajeto inválido');
  const name = String(input.name ?? existing?.name ?? 'Trajeto').trim().slice(0, 160) || 'Trajeto';
  const startedAt = finite(input.startedAt) ? input.startedAt : existing?.startedAt;
  if (!finite(startedAt) || startedAt <= 0) throw httpError(400, 'Início do trajeto inválido');
  const status = ['active', 'paused', 'finished'].includes(input.status)
    ? input.status
    : existing?.status || 'active';
  // Trajeto reaberto volta a não ter fim.
  const endedAt = status !== 'finished' ? null : finite(input.endedAt) ? input.endedAt : existing?.endedAt ?? null;
  const destinationName = input.destinationName != null
    ? String(input.destinationName).slice(0, 240)
    : existing?.destinationName ?? null;
  const destinationLat = finite(input.destinationLat) ? input.destinationLat : existing?.destinationLat ?? null;
  const destinationLon = finite(input.destinationLon) ? input.destinationLon : existing?.destinationLon ?? null;
  if (destinationLat != null && Math.abs(destinationLat) > 90) throw httpError(400, 'Latitude inválida');
  if (destinationLon != null && Math.abs(destinationLon) > 180) throw httpError(400, 'Longitude inválida');

  let route = input.route !== undefined ? input.route : existing?.route ?? null;
  if (route != null) {
    if (!route || !Array.isArray(route.points) || route.points.length < 2 || route.points.length > 50000) {
      throw httpError(400, 'Rota inválida');
    }
    const points = route.points.map((p) => {
      if (!Array.isArray(p) || p.length < 2 || !finite(p[0]) || !finite(p[1]) || Math.abs(p[0]) > 90 || Math.abs(p[1]) > 180) {
        throw httpError(400, 'Coordenadas da rota inválidas');
      }
      return [p[0], p[1]];
    });
    route = {
      provider: String(route.provider || 'osrm').slice(0, 40),
      points,
      distanceM: finite(route.distanceM) ? route.distanceM : existing?.plannedDistanceM ?? 0,
      durationS: finite(route.durationS) ? route.durationS : existing?.plannedDurationS ?? 0,
    };
  }
  const settings = input.settings !== undefined ? input.settings : existing?.settings ?? null;
  if (settings != null && JSON.stringify(settings).length > 30000) throw httpError(400, 'Configurações grandes demais');
  const num = (v, fallback = 0) => (finite(v) && v >= 0 ? v : fallback);
  const stages = Array.isArray(input.stages) ? input.stages.slice(0, 5000) : existing?.stages ?? [];
  const stops = Array.isArray(input.stops) ? input.stops.slice(0, 5000) : existing?.stops ?? [];
  const gaps = Array.isArray(input.gaps) ? input.gaps.slice(0, 2000) : existing?.gaps ?? [];
  const stageState = typeof input.stageState === 'string' ? input.stageState.slice(0, 40) : existing?.stageState ?? null;
  if (JSON.stringify({ stages, stops, gaps }).length > 400000) throw httpError(400, 'Etapas e paradas grandes demais');

  return {
    id,
    name,
    startedAt,
    endedAt,
    status,
    destinationName,
    destinationLat,
    destinationLon,
    plannedDistanceM: finite(input.plannedDistanceM) ? input.plannedDistanceM : route?.distanceM ?? existing?.plannedDistanceM ?? null,
    plannedDurationS: finite(input.plannedDurationS) ? input.plannedDurationS : route?.durationS ?? existing?.plannedDurationS ?? null,
    route,
    distanceM: num(input.distanceM, existing?.distanceM ?? 0),
    movingMs: num(input.movingMs, existing?.movingMs ?? 0),
    elapsedMs: num(input.elapsedMs, existing?.elapsedMs ?? 0),
    maxSpeedKmh: num(input.maxSpeedKmh, existing?.maxSpeedKmh ?? 0),
    pausedMs: num(input.pausedMs, existing?.pausedMs ?? 0),
    gapMs: num(input.gapMs, existing?.gapMs ?? 0),
    stageState,
    stages,
    stops,
    gaps,
    settings,
  };
}

function validateRecord(record, lineNo) {
  if (!record || typeof record !== 'object') throw httpError(400, `Linha ${lineNo}: registro inválido`);
  if (!Number.isInteger(record.seq) || record.seq < 1) throw httpError(400, `Linha ${lineNo}: seq inválido`);
  if (!finite(record.t) || record.t <= 0) throw httpError(400, `Linha ${lineNo}: tempo inválido`);
  if (record.type === 'point') {
    if (!finite(record.lat) || Math.abs(record.lat) > 90) throw httpError(400, `Linha ${lineNo}: latitude inválida`);
    if (!finite(record.lon) || Math.abs(record.lon) > 180) throw httpError(400, `Linha ${lineNo}: longitude inválida`);
    const optional = (v) => (finite(v) ? v : null);
    return {
      type: 'point',
      seq: record.seq,
      t: record.t,
      lat: record.lat,
      lon: record.lon,
      alt: optional(record.alt),
      acc: optional(record.acc),
      kmh: optional(record.kmh),
      heading: optional(record.heading),
      mark: record.mark === true,
    };
  }
  if (record.type === 'event') {
    const eventType = String(record.eventType || '').trim().slice(0, 64);
    if (!eventType) throw httpError(400, `Linha ${lineNo}: tipo de evento inválido`);
    let data = record.data ?? null;
    if (data != null && typeof data !== 'object') throw httpError(400, `Linha ${lineNo}: dados do evento inválidos`);
    if (data != null && JSON.stringify(data).length > 16000) data = { truncated: true };
    return { type: 'event', seq: record.seq, t: record.t, eventType, data };
  }
  throw httpError(400, `Linha ${lineNo}: tipo de registro inválido`);
}

function parseNdjson(text) {
  const records = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith('#')) continue;
    let parsed;
    try {
      parsed = JSON.parse(line);
    } catch {
      throw httpError(400, `Linha ${i + 1}: JSON inválido`);
    }
    records.push(validateRecord(parsed, i + 1));
    if (records.length > 5000) throw httpError(413, 'Bloco com registros demais');
  }
  return records;
}

function publicTrip(trip) {
  return {
    id: trip.id,
    name: trip.name,
    startedAt: trip.startedAt,
    endedAt: trip.endedAt,
    status: trip.status,
    destinationName: trip.destinationName,
    plannedDistanceM: trip.plannedDistanceM,
    plannedDurationS: trip.plannedDurationS,
    distanceM: trip.distanceM,
    movingMs: trip.movingMs,
    elapsedMs: trip.elapsedMs,
    maxSpeedKmh: trip.maxSpeedKmh,
    updatedAt: trip.updatedAt,
  };
}

function livePayload(db, share) {
  const trip = db.getTripAny(share.tripId);
  if (!trip) return null;
  const points = db.getPoints(trip.id).map((p) => ({
    seq: p.seq, t: p.t, lat: p.lat, lon: p.lon, alt: p.alt, kmh: p.kmh, mark: p.mark,
  }));
  const events = db.getEvents(trip.id)
    .filter((e) => ['city_enter', 'mark', 'trip_started', 'trip_paused', 'trip_resumed', 'trip_finished'].includes(e.type))
    .map((e) => ({ t: e.t, type: e.type, data: e.data }));
  return {
    trip: publicTrip(trip),
    route: trip.route,
    points,
    events,
    live: db.getLiveState(trip.id),
    share: { expiresAt: share.expiresAt },
    serverTime: Date.now(),
  };
}

function contentTypeFor(filePath) {
  return MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
}

const SESSION_MS = 12 * 3600 * 1000;

// Placa livre: só letras e números, em maiúsculas, sem traço ou ponto. Mínimo de 3 caracteres.
function normalizePlate(value) {
  const plate = String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  return plate.length >= 3 ? plate : null;
}

// Token OpenVibe (hbt_...) opcional no cadastro do veículo. Valida antes de salvar.
function readOpenvibeToken(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const token = value.trim();
  if (!/^hbt_[A-Za-z0-9]{20,}$/.test(token)) throw httpError(400, 'Token OpenVibe inválido (deve começar com hbt_)');
  return token;
}

function readVehicleToken(body) {
  return readOpenvibeToken(body.openvibeToken);
}

// Lista os canais (managed streams) da conta OpenVibe dona do token.
async function openvibeManagedStreams(token) {
  let res;
  try {
    res = await fetch('https://openvibe.live/api/streams/managed', {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw httpError(502, 'A OpenVibe não respondeu agora. Tente de novo em instantes.');
  }
  if (res.status === 401 || res.status === 403) throw httpError(400, 'A OpenVibe recusou a chave. Confira se ela foi copiada inteira.');
  if (!res.ok) throw httpError(502, `OpenVibe respondeu com erro ${res.status}`);
  return res.json();
}

// Canal da viatura: o primeiro da conta. O aparelho publica nele e o painel assiste nele (mesma regra nos dois).
async function openvibeSlot(token) {
  const data = await openvibeManagedStreams(token);
  const slot = (data.managed_streams || [])[0];
  if (!slot) throw httpError(404, 'A conta OpenVibe não tem canal');
  return slot;
}

// --- Visualização WebRTC (proxy de sinalização) ---
// Tipos que o navegador pode enviar à OpenVibe (protocolo do /ws/broadcast, role=viewer).
const VIEW_OUT_TYPES = new Set(['watch', 'sfu-viewer-create-transport', 'sfu-viewer-connect-transport', 'sfu-viewer-consume']);
// Uma visualização por sessão de admin: admin_token_hash -> { plate, ws }.
const viewers = new Map();

async function openViewerStream(db, adminHash, plate, req, res) {
  const token = db.getVehicleToken(plate);
  if (!token) throw httpError(404, 'Veículo sem chave OpenVibe cadastrada');
  // Mesmo canal que o aparelho publica: o primeiro da conta (managed_streams[0]), como no envio.
  const slot = await openvibeSlot(token);
  // A sessão ao vivo deste canal (id da transmissão, usado no WebSocket de viewer).
  const live = await openvibePublicLive(null, slot.id);
  if (!live) throw httpError(409, 'A transmissão não está ao vivo agora');

  const prev = viewers.get(adminHash);
  if (prev) { try { prev.ws.close(); } catch { /* ignore */ } viewers.delete(adminHash); }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-store',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write(': conectado\n\n');
  const send = (obj) => { if (!res.writableEnded) res.write(`data: ${JSON.stringify(obj)}\n\n`); };
  const keepAlive = setInterval(() => { if (!res.writableEnded) res.write(': ping\n\n'); }, 15000);

  // O token vai só na URL do WebSocket feito pelo servidor (documentado pela OpenVibe). Nunca chega ao navegador nem aos logs.
  const ws = new WebSocket(`wss://openvibe.live/ws/broadcast?streamId=${encodeURIComponent(live.id)}&role=viewer&token=${encodeURIComponent(token)}`);
  const entry = { plate, ws };
  viewers.set(adminHash, entry);

  ws.addEventListener('message', (e) => {
    let msg;
    try { msg = JSON.parse(String(e.data)); } catch { return; }
    send(msg);
  });
  ws.addEventListener('close', (e) => {
    send({ type: 'upstream-closed', code: e.code });
    clearInterval(keepAlive);
    if (viewers.get(adminHash) === entry) viewers.delete(adminHash);
    if (!res.writableEnded) res.end();
  });
  ws.addEventListener('error', () => { /* o evento close vem em seguida */ });
  res.on('close', () => {
    clearInterval(keepAlive);
    if (viewers.get(adminHash) === entry) viewers.delete(adminHash);
    try { ws.close(); } catch { /* ignore */ }
  });
}

// Lista pública de transmissões ao vivo (sem token). Casa a transmissão pelo id da sessão ou do canal gerenciado.
// Traz o usuário (username) e o preview_url (HLS ao vivo). Falhas viram null.
async function openvibePublicLive(sessionId, managedStreamId) {
  try {
    const res = await fetch('https://openvibe.live/api/streams', { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const data = await res.json();
    return (data.streams || []).find((s) =>
      (sessionId && Number(s.id) === Number(sessionId)) ||
      (managedStreamId && Number(s.managed_stream_id) === Number(managedStreamId))) || null;
  } catch {
    return null;
  }
}

function cleanText(value, max) {
  return String(value ?? '').trim().slice(0, max);
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

function verifyPassword(password, stored) {
  const [scheme, salt, hash] = String(stored || '').split('$');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'hex');
  const actual = crypto.scryptSync(String(password), salt, expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

export async function createApp(options = {}) {
  const rootDir = path.resolve(options.rootDir || DEFAULT_ROOT);
  const dbPath = options.dbPath || process.env.DB_PATH || path.join(rootDir, 'data', 'veloff.sqlite');
  const db = openDb(dbPath);

  // Primeiro administrador: criado só quando não existe nenhum e há ADMIN_PASSWORD no ambiente.
  // Sem senha no ambiente não cria admin com senha padrão (a tela de login é pública).
  if (db.countAdmins() === 0 && process.env.ADMIN_PASSWORD) {
    const user = (process.env.ADMIN_USER || 'galera').trim().toLowerCase();
    db.createAdmin(crypto.randomUUID(), user, hashPassword(process.env.ADMIN_PASSWORD));
    console.log(`Administrador criado: ${user}`);
  }
  const geo = options.geo || createGeo(options.geoOptions);
  const sseClients = new Map();
  const heartbeat = setInterval(() => {
    for (const set of sseClients.values()) {
      for (const res of set) {
        try { res.write(': ping\n\n'); } catch { /* ignore */ }
      }
    }
  }, 15000);
  heartbeat.unref?.();

  function notifyToken(token, event, data) {
    const set = sseClients.get(token);
    if (!set) return;
    const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of [...set]) {
      try { res.write(frame); } catch { set.delete(res); }
    }
  }

  function endTokenStreams(token) {
    const set = sseClients.get(token);
    if (!set) return;
    for (const res of [...set]) {
      try {
        res.write('event: revoked\ndata: {}\n\n');
        res.end();
      } catch { /* ignore */ }
    }
    sseClients.delete(token);
  }

  // Gravações (VOD) da conta OpenVibe de uma placa. A conta é compartilhada pelas placas, então cada gravação
  // é ligada aos trajetos da placa pelo horário (com folga de 3 min nas pontas). Usado pelo admin e pelo aparelho.
  async function listRecordings(plate) {
    const token = db.getVehicleToken(plate);
    if (!token) throw httpError(404, 'Este veículo ainda não tem chave OpenVibe cadastrada');
    let res;
    try {
      res = await fetch('https://openvibe.live/api/vods/mine?limit=100', {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(10000),
      });
    } catch {
      throw httpError(502, 'Não consegui consultar as gravações agora. Tente de novo.');
    }
    if (res.status === 401 || res.status === 403) throw httpError(400, 'A OpenVibe recusou a chave deste veículo.');
    if (!res.ok) throw httpError(502, `A OpenVibe respondeu com erro ${res.status}`);
    const data = await res.json();
    const trips = db.tripsByPlate(plate);
    const pad = 180000;
    const vods = (data.vods || []).map((v) => {
      const endMs = Date.parse(v.created_at) || 0;
      const durS = Number(v.duration_seconds ?? v.duration) || 0;
      const from = endMs - durS * 1000 - pad;
      const to = endMs + pad;
      const tripIds = trips
        .filter((t) => t.startedAt <= to && (t.endedAt || Date.now()) >= from)
        .map((t) => t.id);
      return {
        id: v.id,
        title: v.title || 'Gravação',
        createdAt: v.created_at,
        durationS: durS,
        status: v.status,
        thumbnail: v.thumbnail_url || null,
        playbackUrl: v.status === 'ready' ? (v.playback_url || v.file_url || null) : null,
        tripIds,
      };
    });
    const channel = db.getVehicle(plate)?.openvibeChannel || null;
    return {
      plate,
      vods,
      galleryUrl: channel ? `https://openvibe.live/@${encodeURIComponent(channel)}` : 'https://openvibe.live/dashboard',
    };
  }

  function authDevice(req) {
    const header = req.headers.authorization || '';
    const match = /^Bearer\s+(.+)$/i.exec(header);
    if (!match) throw httpError(401, 'Autenticação necessária');
    const device = db.getDeviceByTokenHash(sha256(match[1].trim()));
    if (!device) throw httpError(401, 'Dispositivo não reconhecido');
    return device;
  }

  function adminFrom(req) {
    const match = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '');
    if (!match) throw httpError(401, 'Entre como administrador');
    const session = db.getAdminSession(sha256(match[1].trim()));
    if (!session) throw httpError(401, 'Sessão expirada. Entre de novo');
    return { ...session, tokenHash: sha256(match[1].trim()) };
  }

  function summaryTrip(t) {
    return {
      id: t.id,
      name: t.name,
      plate: t.plate,
      driverName: t.driverName,
      status: t.status,
      startedAt: t.startedAt,
      endedAt: t.endedAt,
      distanceM: t.distanceM,
      maxSpeedKmh: t.maxSpeedKmh,
      movingMs: t.movingMs,
      elapsedMs: t.elapsedMs,
      destinationName: t.destinationName,
    };
  }

  // Painel ao vivo: cada placa da frota (e placas desconhecidas que estão transmitindo).
  const videoBeats = new Map(); // placa -> { at, live } (em memória; aviso do aparelho a cada ~10 s)
  const lastDiag = new Map(); // placa -> { at, reply } (último retorno da OpenVibe mostrado no app)
  function buildBoard() {
    const now = Date.now();
    const lastSeen = db.lastSeenByPlate();
    const activeByPlate = new Map();
    for (const t of db.activeTripsWithPlate()) {
      if (!activeByPlate.has(t.plate)) activeByPlate.set(t.plate, t);
    }
    const videoByPlate = new Map();
    for (const [plate, beat] of videoBeats) {
      if (beat.live && now - beat.at < 30000) videoByPlate.set(plate, true);
    }
    const vehicles = db.listVehicles();
    const known = new Set(vehicles.map((v) => v.plate));
    const entries = [
      ...vehicles.map((v) => ({ plate: v.plate, name: v.name, notes: v.notes, registered: true })),
      ...[...new Set([...activeByPlate.keys(), ...videoByPlate.keys()])]
        .filter((p) => !known.has(p))
        .map((p) => ({ plate: p, name: '', notes: '', registered: false })),
    ];
    return {
      now,
      vehicles: entries.map((v) => {
        const trip = activeByPlate.get(v.plate) || null;
        const live = trip ? db.getLiveState(trip.id) : null;
        const fresh = !!live && now - (live.updatedAt || 0) < 30000;
        const video = videoByPlate.get(v.plate) === true;
        let status = 'offline';
        if (trip && fresh && live.status === 'active') status = 'transmitting';
        else if (trip && fresh && live.status === 'paused') status = 'paused';
        else if (trip) status = 'no-signal';
        // Vídeo no ar sem viagem com telemetria: mostra como transmitindo ao vivo.
        if (video && (status === 'offline' || status === 'no-signal')) status = 'video';
        return {
          ...v,
          status,
          video,
          driverName: trip?.driverName || null,
          tripId: trip?.id || null,
          tripName: trip?.name || null,
          live: live
            ? {
              updatedAt: live.updatedAt,
              lat: live.lat,
              lon: live.lon,
              speedKmh: live.speedKmh,
              distanceM: live.distanceM,
              elapsedMs: live.elapsedMs,
              city: live.city,
            }
            : null,
          lastSeen: lastSeen.get(v.plate) || null,
        };
      }),
    };
  }

  async function handleAdmin(req, res, method, parts, url) {
    const sub = parts[2];
    if (sub === 'login' && method === 'POST') {
      const body = await readJson(req, 4096);
      const username = cleanText(body.username, 60).toLowerCase();
      const admin = username ? db.getAdminByUsername(username) : null;
      if (!admin || !verifyPassword(body.password, admin.pass_hash)) {
        throw httpError(401, 'Usuário ou senha incorretos');
      }
      const token = randomToken(32);
      db.createAdminSession(sha256(token), admin.id, Date.now() + SESSION_MS);
      return sendJson(res, 200, { token, username: admin.username });
    }

    const session = adminFrom(req);
    if (sub === 'logout' && method === 'POST') {
      db.deleteAdminSession(session.tokenHash);
      return sendJson(res, 200, { ok: true });
    }
    if (sub === 'me' && method === 'GET') return sendJson(res, 200, { username: session.username });
    if (sub === 'board' && method === 'GET') return sendJson(res, 200, buildBoard());
    if (sub === 'diag' && method === 'GET') {
      const plate = normalizePlate(parts[3] || '');
      return sendJson(res, 200, lastDiag.get(plate) || { at: null, reply: null });
    }

    // Visualização: lê o canal da OpenVibe da placa e procura um endereço de player/embed na resposta.
    // Somente leitura: não cria canal e nunca devolve chaves (campos com key/token/secret são ocultados).
    if (sub === 'watch' && method === 'GET') {
      const plate = normalizePlate(parts[3] || '');
      if (!plate) throw httpError(400, 'Placa inválida');
      const token = db.getVehicleToken(plate);
      if (!token) throw httpError(404, 'Veículo sem chave OpenVibe cadastrada');
      const stream = await openvibeSlot(token);
      // Ao vivo: a leitura pública do stream traz o canal (@usuario). Salva na placa para as próximas vezes.
      let channel = null;
      let preview = null;
      if (stream.is_currently_live) {
        const session = await openvibePublicLive(stream.live_session_id, stream.id);
        channel = session?.username || null;
        preview = session?.preview_url || null;
        if (channel) db.setVehicleChannel(plate, channel);
      }
      const saved = db.getVehicle(plate)?.openvibeChannel || null;
      const live = !!stream.is_currently_live;
      return sendJson(res, 200, {
        live,
        channel: live ? channel || saved : saved,
        // Player: página pública do canal da OpenVibe (só quando está ao vivo).
        embedUrl: live && (channel || saved) ? `https://openvibe.live/@${encodeURIComponent(channel || saved)}` : null,
        preview,
      });
    }

    // Visualização ao vivo (WebRTC via SFU da OpenVibe). O navegador não fala com a OpenVibe diretamente:
    // este servidor abre o WebSocket de viewer com a chave da placa, repassa as mensagens por SSE e aceita
    // do navegador somente os tipos de sinalização do protocolo.
    if (sub === 'view' && parts[4] === 'events' && method === 'GET') {
      const plate = normalizePlate(parts[3] || '');
      if (!plate) throw httpError(400, 'Placa inválida');
      return openViewerStream(db, session.tokenHash, plate, req, res);
    }
    if (sub === 'view' && parts[4] === 'send' && method === 'POST') {
      const plate = normalizePlate(parts[3] || '');
      const v = viewers.get(session.tokenHash);
      if (!v || v.plate !== plate) throw httpError(409, 'Sem visualização ativa para esta placa');
      const body = await readJson(req, 65536);
      if (!VIEW_OUT_TYPES.has(body.type)) throw httpError(400, 'Mensagem não permitida');
      if (v.ws.readyState !== 1) throw httpError(409, 'Conexão com a OpenVibe fechada');
      v.ws.send(JSON.stringify(body));
      return sendJson(res, 200, { ok: true });
    }

    if (sub === 'vehicles') {
      if (parts.length === 3 && method === 'GET') return sendJson(res, 200, { vehicles: db.listVehicles() });
      if (parts.length === 3 && method === 'POST') {
        const body = await readJson(req, 16384);
        const plate = normalizePlate(body.plate);
        if (!plate) throw httpError(400, 'Placa inválida (mínimo 3 letras ou números)');
        const token = readVehicleToken(body);
        db.saveVehicle(plate, cleanText(body.name, 80).toUpperCase(), cleanText(body.notes, 500));
        if (body.recordMode !== undefined) {
          if (!RECORD_MODES.includes(body.recordMode)) throw httpError(400, 'Modo de gravação inválido');
          db.setVehicleRecordMode(plate, body.recordMode);
        }
        if (token) db.setVehicleToken(plate, token);
        return sendJson(res, 201, { vehicle: db.getVehicle(plate) });
      }
      const plate = normalizePlate(parts[3]);
      if (!plate) throw httpError(400, 'Placa inválida');
      if (method === 'PUT') {
        const body = await readJson(req, 16384);
        const token = readVehicleToken(body);
        db.saveVehicle(plate, cleanText(body.name, 80).toUpperCase(), cleanText(body.notes, 500));
        if (body.recordMode !== undefined) {
          if (!RECORD_MODES.includes(body.recordMode)) throw httpError(400, 'Modo de gravação inválido');
          db.setVehicleRecordMode(plate, body.recordMode);
        }
        if (token) db.setVehicleToken(plate, token);
        return sendJson(res, 200, { vehicle: db.getVehicle(plate) });
      }
      if (method === 'DELETE') {
        if (!db.deleteVehicle(plate)) throw httpError(404, 'Veículo não cadastrado');
        return sendJson(res, 200, { ok: true });
      }
    }

    // Gravações (VOD) da placa, para o painel admin.
    if (sub === 'recordings' && method === 'GET') {
      const plate = normalizePlate(url.searchParams.get('plate') || '');
      if (!plate) throw httpError(400, 'Informe a placa');
      return sendJson(res, 200, await listRecordings(plate));
    }

    if (sub === 'trips' && method === 'GET') {
      if (parts.length === 3) {
        const plate = normalizePlate(url.searchParams.get('plate') || '');
        const trips = plate ? db.tripsByPlate(plate) : db.tripsAllWithPlate();
        return sendJson(res, 200, { trips: trips.map(summaryTrip) });
      }
      const trip = db.getTripAny(parts[3]);
      if (!trip) throw httpError(404, 'Trajeto não encontrado');
      const owner = db.getTripVehicle(trip.id);
      const detail = db.getTripDetail(trip, false);
      return sendJson(res, 200, {
        trip: { ...summaryTrip({ ...detail, plate: owner?.plate, driverName: owner?.driverName }), route: detail.route, points: detail.points, events: detail.events },
        live: db.getLiveState(trip.id),
      });
    }

    throw httpError(404, 'Rota não encontrada');
  }

  function ownedTrip(device, id) {
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(id)) throw httpError(400, 'ID do trajeto inválido');
    const trip = db.getTrip(id, device.id);
    if (!trip) throw httpError(404, 'Trajeto não encontrado');
    return trip;
  }

  async function handleApi(req, res, url) {
    const method = req.method || 'GET';
    const parts = url.pathname.split('/').filter(Boolean).map((p) => decodeURIComponent(p));

    if (parts[1] === 'health' && method === 'GET') {
      return sendJson(res, 200, { ok: true, sqlite: true, now: Date.now() });
    }

    if (parts[1] === 'device' && method === 'POST') {
      const deviceId = crypto.randomUUID();
      const token = randomToken(32);
      db.createDevice(deviceId, sha256(token));
      return sendJson(res, 201, { deviceId, token });
    }

    // Aparelho informa a placa do veículo e o nome do motorista (usado pelo painel admin).
    if (parts[1] === 'device' && parts[2] === 'vehicle' && method === 'PUT') {
      const device = authDevice(req);
      const body = await readJson(req, 4096);
      const plate = body.plate ? normalizePlate(body.plate) : null;
      if (body.plate && !plate) throw httpError(400, 'Placa inválida (mínimo 3 letras ou números)');
      db.setDeviceVehicle(device.id, plate, null);
      // registered: a placa está no cadastro da frota (ícone verde no app).
      const registered = !!plate && !!db.getVehicle(plate);
      return sendJson(res, 200, { ok: true, plate, registered });
    }

    // Usuário individual cola a própria chave OpenVibe (token hbt_) nas configurações do app.
    if (parts[1] === 'device' && parts[2] === 'openvibe' && method === 'PUT') {
      const device = authDevice(req);
      const body = await readJson(req, 4096);
      const token = readOpenvibeToken(body.token);
      db.setDeviceOpenvibe(device.id, token);
      if (!token) return sendJson(res, 200, { ok: true, cleared: true });
      const data = await openvibeManagedStreams(token);
      return sendJson(res, 200, {
        ok: true,
        streams: (data.managed_streams || []).length,
        limit: data.limit ?? null,
      });
    }

    // Endereço de envio (WHIP) do canal ligado a este aparelho.
    if (parts[1] === 'device' && parts[2] === 'whip' && method === 'GET') {
      const device = authDevice(req);
      const info = db.getDeviceInfo(device.id) || {};
      const token = (info.plate && db.getVehicleToken(info.plate)) || info.openvibeToken;
      if (!token) throw httpError(404, 'Nenhuma chave OpenVibe cadastrada para este aparelho');
      const data = await openvibeManagedStreams(token);
      const stream = (data.managed_streams || [])[0];
      if (!stream || !stream.stream_key) throw httpError(404, 'A conta OpenVibe não tem canal de transmissão');
      return sendJson(res, 200, {
        whipUrl: `https://whip.openvibe.live/whip/${stream.stream_key}`,
        title: stream.title || null,
        streams: (data.managed_streams || []).length,
        limit: data.limit ?? null,
      });
    }

    // Retorno da OpenVibe como o app mostrou na tela (diagnóstico). Guardado por placa, em memória.
    if (parts[1] === 'device' && parts[2] === 'diag' && method === 'PUT') {
      const device = authDevice(req);
      const body = await readJson(req, 8192);
      const plate = (db.getDeviceInfo(device.id) || {}).plate;
      if (plate) lastDiag.set(plate, { at: Date.now(), reply: body.reply ?? null });
      return sendJson(res, 200, { ok: true });
    }

    // Aparelho avisa que o vídeo (WHIP) está no ar. O vídeo vai direto à OpenVibe; este aviso é só para o painel.
    if (parts[1] === 'device' && parts[2] === 'video' && method === 'PUT') {
      const device = authDevice(req);
      const body = await readJson(req, 1024);
      const plate = (db.getDeviceInfo(device.id) || {}).plate;
      if (plate) videoBeats.set(plate, { at: Date.now(), live: body.live === true });
      return sendJson(res, 200, { ok: true });
    }

    // Galeria do aparelho: gravações da placa dele (mesma regra do painel admin).
    if (parts[1] === 'device' && parts[2] === 'recordings' && method === 'GET') {
      const device = authDevice(req);
      const plate = (db.getDeviceInfo(device.id) || {}).plate;
      if (!plate) throw httpError(400, 'Cadastre a placa do veículo primeiro');
      return sendJson(res, 200, await listRecordings(plate));
    }

    // Configuração da gravação do veículo (definida no painel admin). O aparelho aplica o modo sem passar pelo destino.
    if (parts[1] === 'device' && parts[2] === 'config' && method === 'GET') {
      const device = authDevice(req);
      const plate = (db.getDeviceInfo(device.id) || {}).plate || null;
      const vehicle = plate ? db.getVehicle(plate) : null;
      return sendJson(res, 200, {
        plate,
        recordMode: vehicle?.recordMode || 'destino',
        recordModes: RECORD_MODES,
        // Variável de sistema: velocidade (km/h) que liga a gravação no modo 'velocidade'.
        recordStartKmh: RECORD_START_KMH,
      });
    }

    if (parts[1] === 'admin') {
      return handleAdmin(req, res, method, parts, url);
    }

    // Public live endpoints
    if (parts[1] === 'live' && parts[2]) {
      const token = parts[2];
      const share = db.getShare(token);
      if (!share) return sendError(res, 404, 'Link ao vivo indisponível ou expirado');
      if (method === 'GET' && parts.length === 3) {
        const payload = livePayload(db, share);
        if (!payload) return sendError(res, 404, 'Trajeto não encontrado');
        return sendJson(res, 200, payload, { 'X-Robots-Tag': 'noindex, nofollow' });
      }
      if (method === 'GET' && parts[3] === 'stream') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
          'X-Robots-Tag': 'noindex, nofollow',
        });
        res.write('retry: 3000\n\n');
        res.write(`event: hello\ndata: ${JSON.stringify({ now: Date.now() })}\n\n`);
        let set = sseClients.get(token);
        if (!set) {
          set = new Set();
          sseClients.set(token, set);
        }
        set.add(res);
        res.on('close', () => {
          set.delete(res);
          if (!set.size) sseClients.delete(token);
        });
        return undefined;
      }
      return sendError(res, 405, 'Método não permitido');
    }

    const device = authDevice(req);

    if (parts[1] === 'trips' && parts.length === 2) {
      if (method === 'GET') {
        return sendJson(res, 200, { trips: db.listTrips(device.id) });
      }
      if (method === 'POST') {
        const body = await readJson(req);
        const existing = db.getTrip(String(body.id || ''), device.id);
        const trip = sanitizeTrip(body, existing);
        const saved = db.saveTrip(trip, device.id);
        return sendJson(res, existing ? 200 : 201, { trip: saved });
      }
      return sendError(res, 405, 'Método não permitido');
    }

    if (parts[1] === 'trips' && parts[2]) {
      const tripId = parts[2];
      const trip = ownedTrip(device, tripId);

      if (parts.length === 3) {
        if (method === 'GET') {
          return sendJson(res, 200, db.getTripDetail(trip));
        }
        if (method === 'DELETE') {
          for (const token of db.activeShareTokens(tripId)) endTokenStreams(token);
          db.deleteTrip(tripId, device.id);
          return sendJson(res, 200, { ok: true });
        }
        return sendError(res, 405, 'Método não permitido');
      }

      if (parts[3] === 'ingest' && method === 'POST') {
        const chunkId = String(req.headers['x-chunk-id'] || url.searchParams.get('chunkId') || '').trim();
        if (!/^[A-Za-z0-9_.:-]{6,100}$/.test(chunkId)) throw httpError(400, 'chunkId inválido');
        const contentType = String(req.headers['content-type'] || '');
        const raw = await readBody(req, 8 * 1024 * 1024);
        let records;
        if (contentType.includes('application/json')) {
          let body;
          try { body = JSON.parse(raw); } catch { throw httpError(400, 'JSON inválido'); }
          if (body && Array.isArray(body.records)) {
            records = body.records.map((r, i) => validateRecord(r, i + 1));
          } else {
            records = parseNdjson(raw);
          }
        } else {
          records = parseNdjson(raw);
        }
        const result = db.ingestChunk(tripId, chunkId, records);
        const state = db.getLiveState(tripId);
        if (state) {
          for (const token of db.activeShareTokens(tripId)) notifyToken(token, 'update', { updatedAt: Date.now() });
        }
        return sendJson(res, 200, { ok: true, ...result });
      }

      if (parts[3] === 'live' && method === 'POST') {
        const body = await readJson(req, 64 * 1024);
        const num = (v, min, max) => (finite(v) && v >= min && v <= max ? v : null);
        const state = {
          updatedAt: Date.now(),
          lat: num(body.lat, -90, 90),
          lon: num(body.lon, -180, 180),
          speedKmh: num(body.speedKmh, 0, 1000),
          city: body.city ? String(body.city).slice(0, 120) : null,
          state: body.state ? String(body.state).slice(0, 80) : null,
          progress: num(body.progress, 0, 1),
          remainingM: num(body.remainingM, 0, 1e8),
          etaS: num(body.etaS, 0, 1e7),
          distanceM: num(body.distanceM, 0, 1e8),
          elapsedMs: num(body.elapsedMs, 0, 1e10),
          status: ['active', 'paused', 'finished'].includes(body.status) ? body.status : trip.status,
        };
        db.saveLiveState(tripId, state);
        for (const token of db.activeShareTokens(tripId)) notifyToken(token, 'update', { live: state });
        return sendJson(res, 200, { ok: true, live: state });
      }

      if (parts[3] === 'share') {
        if (method === 'GET') {
          const active = db.getActiveShare(tripId);
          return sendJson(res, 200, {
            share: active ? { ...active, path: `/live/${active.token}` } : null,
          });
        }
        if (method === 'POST') {
          const body = await readJson(req, 8 * 1024);
          const requested = finite(body.expiresInHours) ? body.expiresInHours : 72;
          const hours = Math.max(1, Math.min(720, requested));
          for (const token of db.activeShareTokens(tripId)) endTokenStreams(token);
          const token = randomToken(24);
          const share = db.createShare(tripId, token, Date.now() + hours * 3600 * 1000);
          return sendJson(res, 201, { share: { ...share, path: `/live/${token}` } });
        }
        if (method === 'DELETE') {
          for (const token of db.activeShareTokens(tripId)) endTokenStreams(token);
          db.revokeShares(tripId);
          return sendJson(res, 200, { ok: true });
        }
        return sendError(res, 405, 'Método não permitido');
      }
      return sendError(res, 404, 'Rota não encontrada');
    }

    if (parts[1] === 'geo' && parts[2] === 'reverse' && method === 'GET') {
      const lat = Number(url.searchParams.get('lat'));
      const lon = Number(url.searchParams.get('lon'));
      if (!finite(lat) || Math.abs(lat) > 90 || !finite(lon) || Math.abs(lon) > 180) {
        throw httpError(400, 'Coordenadas inválidas');
      }
      const street = url.searchParams.get('street') === '1';
      // Rua: célula de ~11 m; cidade: ~1 km.
      const key = street ? `rua:${lat.toFixed(4)},${lon.toFixed(4)}` : `${lat.toFixed(2)},${lon.toFixed(2)}`;
      const cached = db.getGeoCache(key);
      if (cached && Date.now() - cached.fetchedAt < 30 * 24 * 3600 * 1000) {
        return sendJson(res, 200, { place: cached, cached: true });
      }
      try {
        const place = await geo.reverse(lat, lon, { street });
        db.putGeoCache(key, place);
        return sendJson(res, 200, { place, cached: false });
      } catch (err) {
        return sendError(res, err.status || 502, err.message);
      }
    }

    if (parts[1] === 'geo' && parts[2] === 'search' && method === 'GET') {
      const q = String(url.searchParams.get('q') || '').trim();
      if (q.length < 2) return sendJson(res, 200, { results: [] });
      try {
        return sendJson(res, 200, { results: await geo.search(q.slice(0, 160)) });
      } catch (err) {
        return sendError(res, err.status || 502, err.message);
      }
    }

    if (parts[1] === 'route' && method === 'POST') {
      const body = await readJson(req, 16 * 1024);
      const from = body.from;
      const to = body.to;
      const valid = (p) => p && finite(p.lat) && finite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;
      if (!valid(from) || !valid(to)) throw httpError(400, 'Origem ou destino inválidos');
      try {
        const route = await geo.route(from, to);
        return sendJson(res, 200, { route });
      } catch (err) {
        return sendError(res, err.status || 502, err.message);
      }
    }

    return sendError(res, 404, 'Rota não encontrada');
  }

  async function serveStatic(req, res, url) {
    const method = req.method || 'GET';
    if (method !== 'GET' && method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      return res.end();
    }
    let relPath;
    if (url.pathname === '/') relPath = '/index.html';
    else if (/^\/live\/[A-Za-z0-9_-]+\/?$/.test(url.pathname)) relPath = '/live.html';
    else if (url.pathname === '/admin' || url.pathname === '/admin/') relPath = '/admin.html';
    else relPath = decodeURIComponent(url.pathname);
    // Pasta com barra no fim (ex.: /site/) abre o index.html dela, como o DirectoryIndex do Apache em produção.
    if (relPath.endsWith('/')) relPath += 'index.html';

    const normalized = path.posix.normalize(relPath);
    if (!normalized.startsWith('/') || normalized.includes('..') || normalized.includes('\0')) {
      res.writeHead(400);
      return res.end('Bad request');
    }
    const segments = normalized.split('/').filter(Boolean);
    if (!segments.length || BLOCKED_TOP.has(segments[0]) || segments[0].startsWith('.')) {
      res.writeHead(404);
      return res.end('Not found');
    }
    for (const seg of segments) {
      if (seg.startsWith('.') || seg === 'node_modules') {
        res.writeHead(404);
        return res.end('Not found');
      }
    }
    const filePath = path.join(rootDir, ...segments);
    if (!filePath.startsWith(rootDir + path.sep)) {
      res.writeHead(403);
      return res.end('Forbidden');
    }
    let stat;
    try {
      stat = await fsp.stat(filePath);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not found');
    }
    if (!stat.isFile()) {
      res.writeHead(404);
      return res.end('Not found');
    }
    const headers = {
      'Content-Type': contentTypeFor(filePath),
      'Content-Length': stat.size,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    };
    if (segments[0] === 'live.html') headers['X-Robots-Tag'] = 'noindex, nofollow';
    if (method === 'HEAD') {
      res.writeHead(200, headers);
      return res.end();
    }
    res.writeHead(200, headers);
    fs.createReadStream(filePath).pipe(res);
  }

  async function handler(req, res) {
    let url;
    try {
      url = new URL(req.url || '/', 'http://localhost');
    } catch {
      res.writeHead(400);
      return res.end('Bad request');
    }
    try {
      if (url.pathname.startsWith('/api/')) {
        await handleApi(req, res, url);
      } else {
        await serveStatic(req, res, url);
      }
    } catch (err) {
      if (res.headersSent) {
        try { res.end(); } catch { /* ignore */ }
        return;
      }
      const status = err.status && Number.isInteger(err.status) ? err.status : 500;
      if (status >= 500) console.error('[veloff]', err);
      sendError(res, status, status >= 500 ? 'Algo deu errado no servidor. Tente de novo.' : err.message);
    }
  }

  const server = http.createServer(handler);

  return {
    server,
    db,
    listen(port = 0, host = '127.0.0.1') {
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => {
          server.off('error', reject);
          const addr = server.address();
          resolve({ port: addr.port, host: addr.address });
        });
      });
    },
    async close() {
      clearInterval(heartbeat);
      for (const set of sseClients.values()) {
        for (const res of set) {
          try { res.end(); } catch { /* ignore */ }
        }
      }
      sseClients.clear();
      await new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections?.();
      });
      db.close();
    },
  };
}
