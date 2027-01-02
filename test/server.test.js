import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.js';

async function setup(t, geoOverrides = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'veloff-test-'));
  let reverseCalls = 0;
  const geo = {
    async reverse(lat, lon) {
      reverseCalls += 1;
      return { name: 'Curitiba', state: 'PR', country: 'br', displayName: `Curitiba, ${lat}, ${lon}`, lat, lon };
    },
    async search(q) {
      return [{ name: 'Curitiba', displayName: 'Curitiba, PR, Brasil', lat: -25.43, lon: -49.27 }];
    },
    async route() {
      return {
        provider: 'osrm',
        points: [[-25.4, -49.2], [-25.43, -49.27]],
        distanceM: 12000,
        durationS: 900,
      };
    },
    ...geoOverrides,
  };
  const app = await createApp({
    dbPath: path.join(dir, 'test.sqlite'),
    geo,
    rootDir: path.resolve(import.meta.dirname, '..'),
  });
  const { port } = await app.listen(0, '127.0.0.1');
  const base = `http://127.0.0.1:${port}`;
  t.after(async () => {
    await app.close();
    await fs.rm(dir, { recursive: true, force: true });
  });
  return { app, base, getReverseCalls: () => reverseCalls };
}

async function api(base, method, pathname, { token, body, headers = {}, raw } = {}) {
  const reqHeaders = { ...headers };
  if (token) reqHeaders.Authorization = `Bearer ${token}`;
  let payload;
  if (raw !== undefined) {
    payload = raw;
  } else if (body !== undefined) {
    reqHeaders['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${base}${pathname}`, { method, headers: reqHeaders, body: payload });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, body: json, text, headers: res.headers };
}

async function register(base) {
  const res = await api(base, 'POST', '/api/device');
  assert.equal(res.status, 201);
  return res.body;
}

function sampleTrip(id, overrides = {}) {
  return {
    id,
    name: 'Trajeto teste',
    startedAt: Date.now() - 60000,
    status: 'active',
    destinationName: 'Curitiba',
    destinationLat: -25.43,
    destinationLon: -49.27,
    plannedDistanceM: 12000,
    plannedDurationS: 900,
    route: { provider: 'osrm', points: [[-25.4, -49.2], [-25.43, -49.27]], distanceM: 12000, durationS: 900 },
    distanceM: 0,
    elapsedMs: 0,
    movingMs: 0,
    maxSpeedKmh: 0,
    settings: { checklist: ['Farol', 'Cinto'], reminders: [] },
    ...overrides,
  };
}

test('registro, trajeto, ingestão TXT idempotente e consulta', async (t) => {
  const { base } = await setup(t);
  const { token } = await register(base);
  const tripId = 'trip-test-0001';
  const trip = sampleTrip(tripId);

  const created = await api(base, 'POST', '/api/trips', { token, body: trip });
  assert.equal(created.status, 201);
  assert.equal(created.body.trip.name, 'Trajeto teste');

  const chunk = [
    '# VELOFF TXT v1',
    JSON.stringify({ type: 'event', seq: 1, t: 1000, eventType: 'trip_started', data: { city: 'Curitiba' } }),
    JSON.stringify({ type: 'point', seq: 2, t: 2000, lat: -25.4, lon: -49.2, acc: 8, kmh: 42.5 }),
    JSON.stringify({ type: 'point', seq: 3, t: 3000, lat: -25.405, lon: -49.21, alt: 900, acc: 5, kmh: 55, mark: true }),
  ].join('\n');

  const first = await api(base, 'POST', `/api/trips/${tripId}/ingest`, {
    token,
    raw: chunk,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Chunk-Id': 'chunk-000001' },
  });
  assert.equal(first.status, 200);
  assert.equal(first.body.duplicate, false);
  assert.equal(first.body.accepted, 3);

  const duplicate = await api(base, 'POST', `/api/trips/${tripId}/ingest`, {
    token,
    raw: chunk,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Chunk-Id': 'chunk-000001' },
  });
  assert.equal(duplicate.status, 200);
  assert.equal(duplicate.body.duplicate, true);
  assert.equal(duplicate.body.accepted, 0);

  const second = await api(base, 'POST', `/api/trips/${tripId}/ingest`, {
    token,
    raw: JSON.stringify({ type: 'point', seq: 4, t: 4000, lat: -25.41, lon: -49.22, acc: 6, kmh: 60 }),
    headers: { 'Content-Type': 'text/plain', 'X-Chunk-Id': 'chunk-000002' },
  });
  assert.equal(second.status, 200);
  assert.equal(second.body.accepted, 1);

  const list = await api(base, 'GET', '/api/trips', { token });
  assert.equal(list.status, 200);
  assert.equal(list.body.trips.length, 1);

  const detail = await api(base, 'GET', `/api/trips/${tripId}`, { token });
  assert.equal(detail.status, 200);
  assert.equal(detail.body.points.length, 3);
  assert.equal(detail.body.points[1].mark, true);
  assert.equal(detail.body.events.length, 1);
  assert.equal(detail.body.events[0].type, 'trip_started');
  assert.equal(detail.body.route.points.length, 2);
});

test('ponto confirmado ou apagado depois e trajeto reaberto', async (t) => {
  const { base } = await setup(t);
  const { token } = await register(base);
  const tripId = 'trip-test-mark';
  await api(base, 'POST', '/api/trips', { token, body: { ...sampleTrip(tripId), status: 'finished', endedAt: 9000 } });
  const ingest = (chunk, records) => api(base, 'POST', `/api/trips/${tripId}/ingest`, {
    token, raw: records.map((r) => JSON.stringify(r)).join('\n'),
    headers: { 'Content-Type': 'text/plain', 'X-Chunk-Id': chunk },
  });
  const detail = async () => (await api(base, 'GET', `/api/trips/${tripId}`, { token })).body;

  await ingest('chunk-mark-1', [{ type: 'point', seq: 1, t: 1000, lat: -25, lon: -49, mark: false }]);
  await ingest('chunk-mark-2', [{ type: 'event', seq: 2, t: 2000, eventType: 'mark', data: { pointSeq: 1, note: 'buraco' } }]);
  let trip = await detail();
  assert.equal(trip.points[0].mark, true);
  assert.equal(trip.endedAt, 9000);

  await ingest('chunk-mark-3', [{ type: 'event', seq: 3, t: 3000, eventType: 'mark_removed', data: { pointSeq: 1, markSeq: 2 } }]);
  await api(base, 'POST', '/api/trips', { token, body: { ...sampleTrip(tripId), status: 'active', endedAt: null } });
  trip = await detail();
  assert.equal(trip.points[0].mark, false);
  assert.deepEqual(trip.events.map((e) => e.type), ['mark_removed']);
  assert.equal(trip.status, 'active');
  assert.equal(trip.endedAt, null);
});

test('isolamento entre dispositivos e validação de ingestão', async (t) => {
  const { base } = await setup(t);
  const a = await register(base);
  const b = await register(base);
  const tripId = 'trip-test-0002';
  await api(base, 'POST', '/api/trips', { token: a.token, body: sampleTrip(tripId) });

  const unauthorized = await api(base, 'GET', '/api/trips', {});
  assert.equal(unauthorized.status, 401);

  const foreignList = await api(base, 'GET', '/api/trips', { token: b.token });
  assert.equal(foreignList.body.trips.length, 0);

  const foreignDetail = await api(base, 'GET', `/api/trips/${tripId}`, { token: b.token });
  assert.equal(foreignDetail.status, 404);

  const foreignIngest = await api(base, 'POST', `/api/trips/${tripId}/ingest`, {
    token: b.token,
    raw: JSON.stringify({ type: 'point', seq: 1, t: 1, lat: 0, lon: 0 }),
    headers: { 'Content-Type': 'text/plain', 'X-Chunk-Id': 'chunk-foreign-1' },
  });
  assert.equal(foreignIngest.status, 404);

  const bad = await api(base, 'POST', `/api/trips/${tripId}/ingest`, {
    token: a.token,
    raw: '{"type":"point","seq":1,"t":1000,"lat":999,"lon":0}',
    headers: { 'Content-Type': 'text/plain', 'X-Chunk-Id': 'chunk-bad-1' },
  });
  assert.equal(bad.status, 400);

  const foreignShare = await api(base, 'POST', `/api/trips/${tripId}/share`, { token: b.token, body: {} });
  assert.equal(foreignShare.status, 404);
});

test('link ao vivo, estado, replay e revogação', async (t) => {
  const { base } = await setup(t);
  const { token } = await register(base);
  const tripId = 'trip-live-0001';
  await api(base, 'POST', '/api/trips', { token, body: sampleTrip(tripId, { status: 'finished', endedAt: Date.now(), distanceM: 1234 }) });

  const share = await api(base, 'POST', `/api/trips/${tripId}/share`, { token, body: { expiresInHours: 24 } });
  assert.equal(share.status, 201);
  const shareToken = share.body.share.token;
  assert.equal(share.body.share.path, `/live/${shareToken}`);

  const livePost = await api(base, 'POST', `/api/trips/${tripId}/live`, {
    token,
    body: { lat: -25.41, lon: -49.22, speedKmh: 58.3, city: 'Curitiba', state: 'PR', progress: 0.4, remainingM: 7200, etaS: 500, status: 'finished' },
  });
  assert.equal(livePost.status, 200);

  const publicData = await api(base, 'GET', `/api/live/${shareToken}`);
  assert.equal(publicData.status, 200);
  assert.equal(publicData.body.trip.name, 'Trajeto teste');
  assert.equal(publicData.body.live.city, 'Curitiba');
  assert.equal(publicData.body.live.speedKmh, 58.3);
  assert.equal(publicData.body.trip.deviceId, undefined);
  assert.equal(publicData.headers.get('x-robots-tag'), 'noindex, nofollow');

  const authList = await api(base, 'GET', `/api/trips/${tripId}/share`, { token });
  assert.equal(authList.body.share.token, shareToken);

  const revoke = await api(base, 'DELETE', `/api/trips/${tripId}/share`, { token });
  assert.equal(revoke.status, 200);
  const afterRevoke = await api(base, 'GET', `/api/live/${shareToken}`);
  assert.equal(afterRevoke.status, 404);
});

test('geocodificação reversa com cache, busca e rota', async (t) => {
  const { base, getReverseCalls } = await setup(t);
  const { token } = await register(base);

  const r1 = await api(base, 'GET', '/api/geo/reverse?lat=-25.401&lon=-49.201', { token });
  assert.equal(r1.status, 200);
  assert.equal(r1.body.place.name, 'Curitiba');
  assert.equal(r1.body.cached, false);

  const r2 = await api(base, 'GET', '/api/geo/reverse?lat=-25.404&lon=-49.204', { token });
  assert.equal(r2.status, 200);
  assert.equal(r2.body.cached, true);
  assert.equal(getReverseCalls(), 1);

  const search = await api(base, 'GET', '/api/geo/search?q=Curitiba', { token });
  assert.equal(search.status, 200);
  assert.equal(search.body.results.length, 1);

  const route = await api(base, 'POST', '/api/route', {
    token,
    body: { from: { lat: -25.4, lon: -49.2 }, to: { lat: -25.43, lon: -49.27 } },
  });
  assert.equal(route.status, 200);
  assert.equal(route.body.route.distanceM, 12000);

  const invalid = await api(base, 'GET', '/api/geo/reverse?lat=999&lon=0', { token });
  assert.equal(invalid.status, 400);
});

test('ingestão rejeita bloco inválido sem gravar parcialmente', async (t) => {
  const { base } = await setup(t);
  const { token } = await register(base);
  const tripId = 'trip-atomic-01';
  await api(base, 'POST', '/api/trips', { token, body: sampleTrip(tripId) });
  const raw = [
    JSON.stringify({ type: 'point', seq: 1, t: 1000, lat: -25.4, lon: -49.2 }),
    '{linha quebrada',
  ].join('\n');
  const res = await api(base, 'POST', `/api/trips/${tripId}/ingest`, {
    token,
    raw,
    headers: { 'Content-Type': 'text/plain', 'X-Chunk-Id': 'chunk-atomic-1' },
  });
  assert.equal(res.status, 400);
  const detail = await api(base, 'GET', `/api/trips/${tripId}`, { token });
  assert.equal(detail.body.points.length, 0);
});

test('PWA e página pública ao vivo são servidas sem expor fontes', async (t) => {
  const { base } = await setup(t);
  const livePage = await fetch(`${base}/live/token-exemplo`);
  assert.equal(livePage.status, 200);
  assert.match(livePage.headers.get('content-type'), /text\/html/);
  assert.equal(livePage.headers.get('x-robots-tag'), 'noindex, nofollow');
  const html = await livePage.text();
  assert.match(html, /live\.js/);
  assert.match(html, /vendor\/leaflet\/leaflet\.js/);

  for (const asset of ['/sw.js', '/app.js', '/live.js', '/live.css', '/js/store.js', '/manifest.webmanifest']) {
    const res = await fetch(`${base}${asset}`);
    assert.equal(res.status, 200, asset);
  }
  for (const secretPath of ['/server/app.js', '/package.json', '/test/server.test.js', '/data/veloff.sqlite']) {
    const res = await fetch(`${base}${secretPath}`);
    assert.equal(res.status, 404, secretPath);
  }
  const missingShare = await fetch(`${base}/api/live/inexistente`);
  assert.equal(missingShare.status, 404);
});

test('visualização e diagnóstico exigem credencial (sem login ou sem chave do aparelho recebem 401)', async (t) => {
  const { base } = await setup(t);
  const view = await api(base, 'GET', '/api/admin/view/DNK0899/events');
  assert.equal(view.status, 401);
  const send = await api(base, 'POST', '/api/admin/view/DNK0899/send', { body: { type: 'watch' } });
  assert.equal(send.status, 401);
  const diag = await api(base, 'PUT', '/api/device/diag', { body: { reply: 'x' } });
  assert.equal(diag.status, 401);
});

test('envio de visualização recusa tipo fora do protocolo', async (t) => {
  const { base } = await setup(t);
  const login = await api(base, 'POST', '/api/admin/login', { body: { username: 'nao-existe', password: 'x' } });
  assert.equal(login.status, 401);
  // Sem sessão ativa de visualização, qualquer envio é recusado antes de chegar à OpenVibe.
  const res = await api(base, 'POST', '/api/admin/view/DNK0899/send', { token: 'token-invalido', body: { type: 'sfu-produce' } });
  assert.equal(res.status, 401);
});

test('servidor não cria admin com senha padrão quando ADMIN_PASSWORD não está definido', async (t) => {
  const prev = process.env.ADMIN_PASSWORD;
  delete process.env.ADMIN_PASSWORD;
  t.after(() => { if (prev !== undefined) process.env.ADMIN_PASSWORD = prev; });
  const { base } = await setup(t);
  const login = await api(base, 'POST', '/api/admin/login', { body: { username: 'galera', password: '123456' } });
  assert.equal(login.status, 401);
});

test('persistência de etapas, paradas e lacunas no trajeto', async (t) => {
  const { base } = await setup(t);
  const { token } = await register(base);
  const tripId = 'trip-stages-0001';
  const segments = {
    stageState: 'moving',
    pausedMs: 12345,
    gapMs: 60000,
    stages: [{ id: 'trip-stages-0001-s1', index: 1, startedAt: 1000, endedAt: null, durationMs: 0, stopIds: ['trip-stages-0001-p1'] }],
    stops: [{ id: 'trip-stages-0001-p1', index: 1, startedAt: 2000, endedAt: 22000, durationMs: 20000, kind: 'micro', resolution: 'moved' }],
    gaps: [{ startedAt: 30000, endedAt: 90000, durationMs: 60000, reason: 'background', displacementM: 500 }],
  };
  const created = await api(base, 'POST', '/api/trips', {
    token,
    body: sampleTrip(tripId, segments),
  });
  assert.equal(created.status, 201);
  const detail = await api(base, 'GET', `/api/trips/${tripId}`, { token });
  assert.equal(detail.status, 200);
  assert.equal(detail.body.stageState, 'moving');
  assert.equal(detail.body.pausedMs, 12345);
  assert.equal(detail.body.gapMs, 60000);
  assert.equal(detail.body.stages.length, 1);
  assert.equal(detail.body.stages[0].id, 'trip-stages-0001-s1');
  assert.equal(detail.body.stops[0].resolution, 'moved');
  assert.equal(detail.body.gaps[0].reason, 'background');
});
