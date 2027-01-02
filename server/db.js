import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS schema_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS trips (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  ended_at INTEGER,
  status TEXT NOT NULL DEFAULT 'active',
  destination_name TEXT,
  destination_lat REAL,
  destination_lon REAL,
  planned_distance_m REAL,
  planned_duration_s REAL,
  route_json TEXT,
  distance_m REAL NOT NULL DEFAULT 0,
  moving_ms INTEGER NOT NULL DEFAULT 0,
  elapsed_ms INTEGER NOT NULL DEFAULT 0,
  max_speed_kmh REAL NOT NULL DEFAULT 0,
  settings_json TEXT,
  segments_json TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS trips_device_started ON trips(device_id, started_at DESC);

CREATE TABLE IF NOT EXISTS points (
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  t INTEGER NOT NULL,
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  alt REAL,
  acc REAL,
  kmh REAL,
  heading REAL,
  mark INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (trip_id, seq)
);

CREATE TABLE IF NOT EXISTS events (
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  t INTEGER NOT NULL,
  type TEXT NOT NULL,
  data_json TEXT,
  PRIMARY KEY (trip_id, seq)
);
CREATE INDEX IF NOT EXISTS events_trip_type ON events(trip_id, type);

CREATE TABLE IF NOT EXISTS ingest_batches (
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  chunk_id TEXT NOT NULL,
  received_at INTEGER NOT NULL,
  record_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (trip_id, chunk_id)
);

CREATE TABLE IF NOT EXISTS live_links (
  token TEXT PRIMARY KEY,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER,
  revoked_at INTEGER
);
CREATE INDEX IF NOT EXISTS live_links_trip ON live_links(trip_id, revoked_at);

CREATE TABLE IF NOT EXISTS live_state (
  trip_id TEXT PRIMARY KEY REFERENCES trips(id) ON DELETE CASCADE,
  payload_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS admins (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  pass_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS vehicles (
  plate TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS geocode_cache (
  cache_key TEXT PRIMARY KEY,
  payload_json TEXT NOT NULL,
  fetched_at INTEGER NOT NULL
);
`;

// Modos de gravação do veículo (painel admin). 'velocidade' liga ao passar de RECORD_START_KMH.
export const RECORD_MODES = ['desligada', 'destino', 'velocidade', 'sempre'];
export const RECORD_START_KMH = 5;

function parseJson(value, fallback) {
  if (value == null) return fallback;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function tripFromRow(row) {
  if (!row) return null;
  const seg = parseJson(row.segments_json, null) || {};
  return {
    id: row.id,
    name: row.name,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    status: row.status,
    destinationName: row.destination_name,
    destinationLat: row.destination_lat,
    destinationLon: row.destination_lon,
    plannedDistanceM: row.planned_distance_m,
    plannedDurationS: row.planned_duration_s,
    route: parseJson(row.route_json, null),
    distanceM: row.distance_m,
    movingMs: row.moving_ms,
    elapsedMs: row.elapsed_ms,
    maxSpeedKmh: row.max_speed_kmh,
    settings: parseJson(row.settings_json, null),
    stageState: seg.stageState ?? null,
    stages: Array.isArray(seg.stages) ? seg.stages : [],
    stops: Array.isArray(seg.stops) ? seg.stops : [],
    gaps: Array.isArray(seg.gaps) ? seg.gaps : [],
    pausedMs: Number.isFinite(seg.pausedMs) ? seg.pausedMs : 0,
    gapMs: Number.isFinite(seg.gapMs) ? seg.gapMs : 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function pointFromRow(row) {
  return {
    seq: row.seq,
    t: row.t,
    lat: row.lat,
    lon: row.lon,
    alt: row.alt,
    acc: row.acc,
    kmh: row.kmh,
    heading: row.heading,
    mark: !!row.mark,
  };
}

function eventFromRow(row) {
  return {
    seq: row.seq,
    t: row.t,
    type: row.type,
    data: parseJson(row.data_json, null),
  };
}

function vehicleFromRow(row) {
  return {
    plate: row.plate,
    name: row.name,
    notes: row.notes,
    // O token nunca sai do servidor completo: o painel só recebe se existe e os 4 últimos caracteres.
    hasOpenvibeToken: !!row.openvibe_token,
    openvibeTokenTail: row.openvibe_token ? row.openvibe_token.slice(-4) : null,
    // Canal público da OpenVibe (@usuario), salvo na última consulta que o encontrou ao vivo.
    openvibeChannel: row.openvibe_channel || null,
    openvibeChannelAt: row.openvibe_channel_at || null,
    recordMode: row.record_mode || 'destino',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function openDb(dbPath) {
  if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(SCHEMA);
  // Migração: placa e motorista do aparelho (bases antigas não têm essas colunas).
  for (const sql of [
    'ALTER TABLE devices ADD COLUMN plate TEXT',
    'ALTER TABLE devices ADD COLUMN driver_name TEXT',
    'ALTER TABLE vehicles ADD COLUMN openvibe_token TEXT',
    'ALTER TABLE devices ADD COLUMN openvibe_token TEXT',
    'ALTER TABLE vehicles ADD COLUMN openvibe_channel TEXT',
    'ALTER TABLE vehicles ADD COLUMN openvibe_channel_at INTEGER',
    "ALTER TABLE vehicles ADD COLUMN record_mode TEXT NOT NULL DEFAULT 'destino'",
    'ALTER TABLE trips ADD COLUMN segments_json TEXT',
  ]) {
    try { db.exec(sql); } catch { /* coluna já existe */ }
  }
  db.exec('CREATE INDEX IF NOT EXISTS devices_plate ON devices(plate)');
  db.prepare(
    `INSERT INTO schema_meta (key, value) VALUES ('version', '1')
     ON CONFLICT(key) DO NOTHING`
  ).run();

  const stmt = {
    insertDevice: db.prepare('INSERT INTO devices (id, token_hash, created_at) VALUES (?, ?, ?)'),
    deviceByHash: db.prepare('SELECT id, created_at FROM devices WHERE token_hash = ?'),
    setDevicePlate: db.prepare('UPDATE devices SET plate = ?, driver_name = ? WHERE id = ?'),
    setDeviceOpenvibe: db.prepare('UPDATE devices SET openvibe_token = ? WHERE id = ?'),
    deviceInfo: db.prepare('SELECT plate, driver_name, openvibe_token FROM devices WHERE id = ?'),
    countAdmins: db.prepare('SELECT COUNT(*) AS n FROM admins'),
    adminByUsername: db.prepare('SELECT id, username, pass_hash FROM admins WHERE username = ?'),
    insertAdmin: db.prepare('INSERT INTO admins (id, username, pass_hash, created_at) VALUES (?, ?, ?, ?)'),
    insertAdminSession: db.prepare('INSERT INTO admin_sessions (token_hash, admin_id, created_at, expires_at) VALUES (?, ?, ?, ?)'),
    adminSession: db.prepare(`
      SELECT a.id, a.username, s.expires_at FROM admin_sessions s
      JOIN admins a ON a.id = s.admin_id WHERE s.token_hash = ?
    `),
    deleteAdminSession: db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?'),
    purgeAdminSessions: db.prepare('DELETE FROM admin_sessions WHERE expires_at <= ?'),
    listVehicles: db.prepare('SELECT * FROM vehicles ORDER BY plate'),
    vehicleByPlate: db.prepare('SELECT * FROM vehicles WHERE plate = ?'),
    upsertVehicle: db.prepare(`
      INSERT INTO vehicles (plate, name, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(plate) DO UPDATE SET name = excluded.name, notes = excluded.notes, updated_at = excluded.updated_at
    `),
    deleteVehicle: db.prepare('DELETE FROM vehicles WHERE plate = ?'),
    setVehicleToken: db.prepare('UPDATE vehicles SET openvibe_token = ?, updated_at = ? WHERE plate = ?'),
    // Último instante com dados de trajeto por placa (para "visto por último").
    lastSeenByPlate: db.prepare(`
      SELECT d.plate AS plate, MAX(t.updated_at) AS last_seen FROM devices d
      JOIN trips t ON t.device_id = d.id WHERE d.plate IS NOT NULL GROUP BY d.plate
    `),
    activeTripsWithPlate: db.prepare(`
      SELECT t.*, d.plate AS plate, d.driver_name AS driver_name FROM trips t
      JOIN devices d ON d.id = t.device_id
      WHERE d.plate IS NOT NULL AND t.status IN ('active', 'paused')
      ORDER BY t.updated_at DESC
    `),
    tripsByPlate: db.prepare(`
      SELECT t.*, d.plate AS plate, d.driver_name AS driver_name FROM trips t
      JOIN devices d ON d.id = t.device_id
      WHERE d.plate = ? ORDER BY t.started_at DESC LIMIT 300
    `),
    tripsAllWithPlate: db.prepare(`
      SELECT t.*, d.plate AS plate, d.driver_name AS driver_name FROM trips t
      JOIN devices d ON d.id = t.device_id
      ORDER BY t.started_at DESC LIMIT 300
    `),
    tripById: db.prepare('SELECT * FROM trips WHERE id = ? AND device_id = ?'),
    tripByIdAny: db.prepare('SELECT * FROM trips WHERE id = ?'),
    tripsByDevice: db.prepare('SELECT * FROM trips WHERE device_id = ? ORDER BY started_at DESC LIMIT 500'),
    insertTrip: db.prepare(`
      INSERT INTO trips (
        id, device_id, name, started_at, ended_at, status,
        destination_name, destination_lat, destination_lon,
        planned_distance_m, planned_duration_s, route_json,
        distance_m, moving_ms, elapsed_ms, max_speed_kmh, settings_json,
        segments_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `),
    updateTrip: db.prepare(`
      UPDATE trips SET
        name = ?, started_at = ?, ended_at = ?, status = ?,
        destination_name = ?, destination_lat = ?, destination_lon = ?,
        planned_distance_m = ?, planned_duration_s = ?, route_json = ?,
        distance_m = ?, moving_ms = ?, elapsed_ms = ?, max_speed_kmh = ?,
        settings_json = ?, segments_json = ?, updated_at = ?
      WHERE id = ? AND device_id = ?
    `),
    deleteTrip: db.prepare('DELETE FROM trips WHERE id = ? AND device_id = ?'),
    pointsByTrip: db.prepare('SELECT * FROM points WHERE trip_id = ? ORDER BY seq ASC'),
    eventsByTrip: db.prepare('SELECT * FROM events WHERE trip_id = ? ORDER BY seq ASC'),
    insertPoint: db.prepare(`
      INSERT OR IGNORE INTO points (trip_id, seq, t, lat, lon, alt, acc, kmh, heading, mark)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `),
    setPointMark: db.prepare('UPDATE points SET mark = ? WHERE trip_id = ? AND seq = ?'),
    deleteMarkEvent: db.prepare("DELETE FROM events WHERE trip_id = ? AND seq = ? AND type = 'mark'"),
    insertEvent: db.prepare(`
      INSERT OR IGNORE INTO events (trip_id, seq, t, type, data_json)
      VALUES (?, ?, ?, ?, ?)
    `),
    batchById: db.prepare('SELECT chunk_id FROM ingest_batches WHERE trip_id = ? AND chunk_id = ?'),
    insertBatch: db.prepare(
      'INSERT INTO ingest_batches (trip_id, chunk_id, received_at, record_count) VALUES (?, ?, ?, ?)'
    ),
    touchTrip: db.prepare('UPDATE trips SET updated_at = ? WHERE id = ?'),
    shareByToken: db.prepare('SELECT * FROM live_links WHERE token = ?'),
    activeSharesByTrip: db.prepare(
      `SELECT * FROM live_links
       WHERE trip_id = ? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?)
       ORDER BY created_at DESC`
    ),
    insertShare: db.prepare(
      'INSERT INTO live_links (token, trip_id, created_at, expires_at, revoked_at) VALUES (?, ?, ?, ?, NULL)'
    ),
    revokeShares: db.prepare(
      'UPDATE live_links SET revoked_at = ? WHERE trip_id = ? AND revoked_at IS NULL'
    ),
    upsertLive: db.prepare(`
      INSERT INTO live_state (trip_id, payload_json, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(trip_id) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at
    `),
    getLive: db.prepare('SELECT * FROM live_state WHERE trip_id = ?'),
    getGeo: db.prepare('SELECT * FROM geocode_cache WHERE cache_key = ?'),
    putGeo: db.prepare(`
      INSERT INTO geocode_cache (cache_key, payload_json, fetched_at) VALUES (?, ?, ?)
      ON CONFLICT(cache_key) DO UPDATE SET payload_json = excluded.payload_json, fetched_at = excluded.fetched_at
    `),
  };

  function tx(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch { /* ignore */ }
      throw err;
    }
  }

  return {
    raw: db,
    tx,

    createDevice(id, tokenHash) {
      const now = Date.now();
      stmt.insertDevice.run(id, tokenHash, now);
      return { id, createdAt: now };
    },

    getDeviceByTokenHash(hash) {
      return stmt.deviceByHash.get(hash) || null;
    },

    getTrip(id, deviceId) {
      return tripFromRow(stmt.tripById.get(id, deviceId));
    },

    getTripAny(id) {
      return tripFromRow(stmt.tripByIdAny.get(id));
    },

    listTrips(deviceId) {
      return stmt.tripsByDevice.all(deviceId).map(tripFromRow);
    },

    saveTrip(trip, deviceId) {
      const now = Date.now();
      const existing = stmt.tripByIdAny.get(trip.id);
      if (existing && existing.device_id !== deviceId) {
        const err = new Error('Trajeto pertence a outro dispositivo');
        err.status = 409;
        throw err;
      }
      const routeJson = trip.route ? JSON.stringify(trip.route) : null;
      const settingsJson = trip.settings ? JSON.stringify(trip.settings) : null;
      const segmentsJson = JSON.stringify({
        stageState: trip.stageState ?? null,
        stages: trip.stages || [],
        stops: trip.stops || [],
        gaps: trip.gaps || [],
        pausedMs: trip.pausedMs ?? 0,
        gapMs: trip.gapMs ?? 0,
      });
      if (existing) {
        stmt.updateTrip.run(
          trip.name, trip.startedAt, trip.endedAt ?? null, trip.status,
          trip.destinationName ?? null, trip.destinationLat ?? null, trip.destinationLon ?? null,
          trip.plannedDistanceM ?? null, trip.plannedDurationS ?? null, routeJson,
          trip.distanceM ?? 0, trip.movingMs ?? 0, trip.elapsedMs ?? 0, trip.maxSpeedKmh ?? 0,
          settingsJson, segmentsJson, now, trip.id, deviceId
        );
      } else {
        stmt.insertTrip.run(
          trip.id, deviceId, trip.name, trip.startedAt, trip.endedAt ?? null, trip.status,
          trip.destinationName ?? null, trip.destinationLat ?? null, trip.destinationLon ?? null,
          trip.plannedDistanceM ?? null, trip.plannedDurationS ?? null, routeJson,
          trip.distanceM ?? 0, trip.movingMs ?? 0, trip.elapsedMs ?? 0, trip.maxSpeedKmh ?? 0,
          settingsJson, segmentsJson, now, now
        );
      }
      return tripFromRow(stmt.tripByIdAny.get(trip.id));
    },

    deleteTrip(id, deviceId) {
      return stmt.deleteTrip.run(id, deviceId).changes > 0;
    },

    getPoints(tripId) {
      return stmt.pointsByTrip.all(tripId).map(pointFromRow);
    },

    getEvents(tripId) {
      return stmt.eventsByTrip.all(tripId).map(eventFromRow);
    },

    getTripDetail(trip, includeShare = true) {
      return {
        ...trip,
        points: this.getPoints(trip.id),
        events: this.getEvents(trip.id),
        activeShare: includeShare ? this.getActiveShare(trip.id) : null,
      };
    },

    ingestChunk(tripId, chunkId, records) {
      return tx(() => {
        if (stmt.batchById.get(tripId, chunkId)) {
          return { duplicate: true, accepted: 0, records: records.length };
        }
        let accepted = 0;
        for (const rec of records) {
          if (rec.type === 'point') {
            const res = stmt.insertPoint.run(
              tripId, rec.seq, rec.t, rec.lat, rec.lon,
              rec.alt ?? null, rec.acc ?? null, rec.kmh ?? null, rec.heading ?? null,
              rec.mark ? 1 : 0
            );
            accepted += res.changes;
          } else if (rec.type === 'event') {
            const res = stmt.insertEvent.run(
              tripId, rec.seq, rec.t, rec.eventType, rec.data == null ? null : JSON.stringify(rec.data)
            );
            accepted += res.changes;
            // O ponto é gravado ao dizer "marcar ponto" e só vira marcação quando o motorista salva.
            if (rec.eventType === 'mark' && Number.isInteger(rec.data?.pointSeq)) {
              stmt.setPointMark.run(1, tripId, rec.data.pointSeq);
            } else if (rec.eventType === 'mark_removed') {
              if (Number.isInteger(rec.data?.pointSeq)) stmt.setPointMark.run(0, tripId, rec.data.pointSeq);
              if (Number.isInteger(rec.data?.markSeq)) stmt.deleteMarkEvent.run(tripId, rec.data.markSeq);
            }
          }
        }
        stmt.insertBatch.run(tripId, chunkId, Date.now(), records.length);
        stmt.touchTrip.run(Date.now(), tripId);
        return { duplicate: false, accepted, records: records.length };
      });
    },

    getActiveShare(tripId) {
      const row = stmt.activeSharesByTrip.get(tripId, Date.now());
      return row ? { token: row.token, createdAt: row.created_at, expiresAt: row.expires_at } : null;
    },

    createShare(tripId, token, expiresAt) {
      return tx(() => {
        const now = Date.now();
        stmt.revokeShares.run(now, tripId);
        stmt.insertShare.run(token, tripId, now, expiresAt ?? null);
        return { token, createdAt: now, expiresAt: expiresAt ?? null };
      });
    },

    revokeShares(tripId) {
      return stmt.revokeShares.run(Date.now(), tripId).changes;
    },

    getShare(token) {
      const row = stmt.shareByToken.get(token);
      if (!row || row.revoked_at) return null;
      if (row.expires_at != null && row.expires_at <= Date.now()) return null;
      return { token: row.token, tripId: row.trip_id, createdAt: row.created_at, expiresAt: row.expires_at };
    },

    activeShareTokens(tripId) {
      return stmt.activeSharesByTrip.all(tripId, Date.now()).map((r) => r.token);
    },

    saveLiveState(tripId, payload) {
      const now = Date.now();
      stmt.upsertLive.run(tripId, JSON.stringify(payload), now);
      return payload;
    },

    getLiveState(tripId) {
      const row = stmt.getLive.get(tripId);
      if (!row) return null;
      return { ...parseJson(row.payload_json, {}), updatedAt: row.updated_at };
    },

    getGeoCache(key) {
      const row = stmt.getGeo.get(key);
      if (!row) return null;
      return { ...parseJson(row.payload_json, null), fetchedAt: row.fetched_at };
    },

    putGeoCache(key, payload) {
      stmt.putGeo.run(key, JSON.stringify(payload), Date.now());
    },

    getTripVehicle(tripId) {
      const row = db.prepare(`
        SELECT d.plate AS plate, d.driver_name AS driverName FROM trips t
        JOIN devices d ON d.id = t.device_id WHERE t.id = ?
      `).get(tripId);
      return row || null;
    },

    setDeviceOpenvibe(deviceId, token) {
      stmt.setDeviceOpenvibe.run(token ?? null, deviceId);
    },

    getDeviceInfo(deviceId) {
      const row = stmt.deviceInfo.get(deviceId);
      return row ? { plate: row.plate, driverName: row.driver_name, openvibeToken: row.openvibe_token } : null;
    },

    setDeviceVehicle(deviceId, plate, driverName) {
      stmt.setDevicePlate.run(plate ?? null, driverName ?? null, deviceId);
    },

    countAdmins() {
      return stmt.countAdmins.get().n;
    },

    getAdminByUsername(username) {
      return stmt.adminByUsername.get(username) || null;
    },

    createAdmin(id, username, passHash) {
      stmt.insertAdmin.run(id, username, passHash, Date.now());
    },

    createAdminSession(tokenHash, adminId, expiresAt) {
      const now = Date.now();
      stmt.purgeAdminSessions.run(now);
      stmt.insertAdminSession.run(tokenHash, adminId, now, expiresAt);
    },

    getAdminSession(tokenHash) {
      const row = stmt.adminSession.get(tokenHash);
      if (!row || row.expires_at <= Date.now()) return null;
      return { id: row.id, username: row.username, expiresAt: row.expires_at };
    },

    deleteAdminSession(tokenHash) {
      stmt.deleteAdminSession.run(tokenHash);
    },

    listVehicles() {
      return stmt.listVehicles.all().map(vehicleFromRow);
    },

    getVehicle(plate) {
      const row = stmt.vehicleByPlate.get(plate);
      return row ? vehicleFromRow(row) : null;
    },

    saveVehicle(plate, name, notes) {
      const now = Date.now();
      stmt.upsertVehicle.run(plate, name, notes, now, now);
      return this.getVehicle(plate);
    },

    setVehicleToken(plate, token) {
      stmt.setVehicleToken.run(token, Date.now(), plate);
    },

    setVehicleRecordMode(plate, mode) {
      db.prepare('UPDATE vehicles SET record_mode = ?, updated_at = ? WHERE plate = ?').run(mode, Date.now(), plate);
    },

    setVehicleChannel(plate, channel) {
      db.prepare('UPDATE vehicles SET openvibe_channel = ?, openvibe_channel_at = ? WHERE plate = ?').run(channel, Date.now(), plate);
    },

    getVehicleToken(plate) {
      const row = db.prepare('SELECT openvibe_token FROM vehicles WHERE plate = ?').get(plate);
      return row?.openvibe_token || null;
    },

    deleteVehicle(plate) {
      return stmt.deleteVehicle.run(plate).changes > 0;
    },

    lastSeenByPlate() {
      const map = new Map();
      for (const r of stmt.lastSeenByPlate.all()) map.set(r.plate, r.last_seen);
      return map;
    },

    activeTripsWithPlate() {
      return stmt.activeTripsWithPlate.all().map((r) => ({ ...tripFromRow(r), plate: r.plate, driverName: r.driver_name }));
    },

    tripsByPlate(plate) {
      return stmt.tripsByPlate.all(plate).map((r) => ({ ...tripFromRow(r), plate: r.plate, driverName: r.driver_name }));
    },

    tripsAllWithPlate() {
      return stmt.tripsAllWithPlate.all().map((r) => ({ ...tripFromRow(r), plate: r.plate, driverName: r.driver_name }));
    },

    close() {
      db.close();
    },
  };
}
