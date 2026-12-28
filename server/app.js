import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.js';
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
  const endedAt = finite(input.endedAt) ? input.endedAt : existing?.endedAt ?? null;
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

export async function createApp(options = {}) {
  const rootDir = path.resolve(options.rootDir || DEFAULT_ROOT);
  const dbPath = options.dbPath || process.env.DB_PATH || path.join(rootDir, 'data', 'veloff.sqlite');
  const db = openDb(dbPath);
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

  function authDevice(req) {
    const header = req.headers.authorization || '';
    const match = /^Bearer\s+(.+)$/i.exec(header);
    if (!match) throw httpError(401, 'Autenticação necessária');
    const device = db.getDeviceByTokenHash(sha256(match[1].trim()));
    if (!device) throw httpError(401, 'Dispositivo não reconhecido');
    return device;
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
      const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
      const cached = db.getGeoCache(key);
      if (cached && Date.now() - cached.fetchedAt < 30 * 24 * 3600 * 1000) {
        return sendJson(res, 200, { place: cached, cached: true });
      }
      try {
        const place = await geo.reverse(lat, lon);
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
    else relPath = decodeURIComponent(url.pathname);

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
      sendError(res, status, status >= 500 ? 'Erro interno do servidor' : err.message);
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
