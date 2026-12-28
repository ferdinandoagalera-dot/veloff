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

CREATE TABLE IF NOT EXISTS geocode_cache (
  cache_key TEXT PRIMARY KEY,
  payload_json TEXT NOT NULL,
  fetched_at INTEGER NOT NULL
);
`;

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

export function openDb(dbPath) {
  if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(SCHEMA);
  db.prepare(
    `INSERT INTO schema_meta (key, value) VALUES ('version', '1')
     ON CONFLICT(key) DO NOTHING`
  ).run();

  const stmt = {
    insertDevice: db.prepare('INSERT INTO devices (id, token_hash, created_at) VALUES (?, ?, ?)'),
    deviceByHash: db.prepare('SELECT id, created_at FROM devices WHERE token_hash = ?'),
    tripById: db.prepare('SELECT * FROM trips WHERE id = ? AND device_id = ?'),
    tripByIdAny: db.prepare('SELECT * FROM trips WHERE id = ?'),
    tripsByDevice: db.prepare('SELECT * FROM trips WHERE device_id = ? ORDER BY started_at DESC LIMIT 500'),
    insertTrip: db.prepare(`
      INSERT INTO trips (
        id, device_id, name, started_at, ended_at, status,
        destination_name, destination_lat, destination_lon,
        planned_distance_m, planned_duration_s, route_json,
        distance_m, moving_ms, elapsed_ms, max_speed_kmh, settings_json,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `),
    updateTrip: db.prepare(`
      UPDATE trips SET
        name = ?, started_at = ?, ended_at = ?, status = ?,
        destination_name = ?, destination_lat = ?, destination_lon = ?,
        planned_distance_m = ?, planned_duration_s = ?, route_json = ?,
        distance_m = ?, moving_ms = ?, elapsed_ms = ?, max_speed_kmh = ?,
        settings_json = ?, updated_at = ?
      WHERE id = ? AND device_id = ?
    `),
    deleteTrip: db.prepare('DELETE FROM trips WHERE id = ? AND device_id = ?'),
    pointsByTrip: db.prepare('SELECT * FROM points WHERE trip_id = ? ORDER BY seq ASC'),
    eventsByTrip: db.prepare('SELECT * FROM events WHERE trip_id = ? ORDER BY seq ASC'),
    insertPoint: db.prepare(`
      INSERT OR IGNORE INTO points (trip_id, seq, t, lat, lon, alt, acc, kmh, heading, mark)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `),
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
      if (existing) {
        stmt.updateTrip.run(
          trip.name, trip.startedAt, trip.endedAt ?? null, trip.status,
          trip.destinationName ?? null, trip.destinationLat ?? null, trip.destinationLon ?? null,
          trip.plannedDistanceM ?? null, trip.plannedDurationS ?? null, routeJson,
          trip.distanceM ?? 0, trip.movingMs ?? 0, trip.elapsedMs ?? 0, trip.maxSpeedKmh ?? 0,
          settingsJson, now, trip.id, deviceId
        );
      } else {
        stmt.insertTrip.run(
          trip.id, deviceId, trip.name, trip.startedAt, trip.endedAt ?? null, trip.status,
          trip.destinationName ?? null, trip.destinationLat ?? null, trip.destinationLon ?? null,
          trip.plannedDistanceM ?? null, trip.plannedDurationS ?? null, routeJson,
          trip.distanceM ?? 0, trip.movingMs ?? 0, trip.elapsedMs ?? 0, trip.maxSpeedKmh ?? 0,
          settingsJson, now, now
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

    close() {
      db.close();
    },
  };
}
