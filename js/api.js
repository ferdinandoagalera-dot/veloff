import {
  getMeta, setMeta, getTrip, getPendingChunks, getChunk, updateChunk, removeChunkFile, getUnsentChunks,
} from './store.js';

let devicePromise = null;
let syncing = false;
const APP_BASE = location.pathname === '/veloff' || location.pathname.startsWith('/veloff/') ? '/veloff' : '';

function networkError(cause) {
  const err = new Error('Sem conexão com o servidor');
  err.network = true;
  err.cause = cause;
  return err;
}

async function parseResponse(res) {
  const text = await res.text();
  let data = null;
  if (text) {
    try { data = JSON.parse(text); } catch { /* resposta não-JSON */ }
  }
  if (!res.ok) {
    const err = new Error(data?.error || `Erro ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function apiFetch(path, options = {}) {
  let res;
  try {
    res = await fetch(`${APP_BASE}${path}`, options);
  } catch (err) {
    throw networkError(err);
  }
  return parseResponse(res);
}

export async function ensureDevice(force = false) {
  if (devicePromise) return devicePromise;
  devicePromise = (async () => {
    if (!force) {
      const stored = await getMeta('device');
      if (stored?.deviceId && stored?.token) return stored;
    }
    const data = await apiFetch('/api/device', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    const device = { deviceId: data.deviceId, token: data.token };
    await setMeta('device', device);
    return device;
  })();
  try {
    return await devicePromise;
  } catch (err) {
    devicePromise = null;
    throw err;
  }
}

export async function apiAuth(path, { method = 'GET', body, raw, headers = {} } = {}) {
  const device = await ensureDevice();
  const finalHeaders = { ...headers, Authorization: `Bearer ${device.token}` };
  let payload;
  if (raw !== undefined) {
    payload = raw;
  } else if (body !== undefined) {
    finalHeaders['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  return apiFetch(path, { method, headers: finalHeaders, body: payload });
}

export function tripForServer(trip) {
  return {
    id: trip.id,
    name: trip.name,
    startedAt: trip.startedAt,
    endedAt: trip.endedAt ?? null,
    status: trip.status,
    destinationName: trip.destinationName ?? null,
    destinationLat: trip.destinationLat ?? null,
    destinationLon: trip.destinationLon ?? null,
    plannedDistanceM: trip.plannedDistanceM ?? null,
    plannedDurationS: trip.plannedDurationS ?? null,
    route: trip.route ?? null,
    distanceM: trip.distanceM || 0,
    movingMs: trip.movingMs || 0,
    elapsedMs: trip.elapsedMs || 0,
    maxSpeedKmh: trip.maxSpeedKmh || 0,
    settings: trip.settings ?? null,
  };
}

export async function pushTripRemote(trip) {
  return apiAuth('/api/trips', { method: 'POST', body: tripForServer(trip) });
}

export async function fetchRemoteTrips() {
  return apiAuth('/api/trips');
}

export async function fetchRemoteTrip(id) {
  return apiAuth(`/api/trips/${encodeURIComponent(id)}`);
}

export async function deleteTripRemote(id) {
  return apiAuth(`/api/trips/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function ingestChunk(tripId, chunk) {
  return apiAuth(`/api/trips/${encodeURIComponent(tripId)}/ingest`, {
    method: 'POST',
    raw: chunk.text,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'X-Chunk-Id': chunk.id,
    },
  });
}

// Avisa o painel que o vídeo está (ou não) no ar. Melhor esforço: falha em silêncio.
export async function postVideoStatus(live) {
  return apiAuth('/api/device/video', { method: 'PUT', body: { live: !!live } });
}

export async function postLiveState(tripId, state) {
  return apiAuth(`/api/trips/${encodeURIComponent(tripId)}/live`, { method: 'POST', body: state });
}

export async function createShare(tripId, expiresInHours = 72) {
  return apiAuth(`/api/trips/${encodeURIComponent(tripId)}/share`, {
    method: 'POST',
    body: { expiresInHours },
  });
}

export async function getShare(tripId) {
  return apiAuth(`/api/trips/${encodeURIComponent(tripId)}/share`);
}

export async function revokeShare(tripId) {
  return apiAuth(`/api/trips/${encodeURIComponent(tripId)}/share`, { method: 'DELETE' });
}

export async function reverseGeocode(lat, lon) {
  const data = await apiAuth(`/api/geo/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`);
  return data.place;
}

// Rua, bairro e cidade do ponto exato.
export async function reverseStreet(lat, lon) {
  const data = await apiAuth(`/api/geo/reverse?street=1&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`);
  return data.place;
}

export async function searchPlaces(query) {
  const data = await apiAuth(`/api/geo/search?q=${encodeURIComponent(query)}`);
  return data.results || [];
}

export async function requestRoute(from, to) {
  const data = await apiAuth('/api/route', { method: 'POST', body: { from, to } });
  return data.route;
}

export async function queueTripDeletion(tripId) {
  const list = (await getMeta('pendingDeletes')) || [];
  if (!list.includes(tripId)) {
    list.push(tripId);
    await setMeta('pendingDeletes', list);
  }
}

export async function getOutboxStatus() {
  const chunks = await getUnsentChunks();
  let blocked = 0;
  const errors = new Set();
  const trips = new Set();
  for (const c of chunks) {
    trips.add(c.tripId);
    if (c.blocked) blocked += 1;
    if (c.error) errors.add(c.error);
  }
  const deletes = (await getMeta('pendingDeletes')) || [];
  return {
    pending: chunks.length,
    blocked,
    pendingDeletes: deletes.length,
    tripIds: [...trips],
    error: errors.size ? [...errors][0] : null,
  };
}

export async function syncPending(onProgress) {
  if (syncing) return { busy: true };
  if (!navigator.onLine) return { offline: true, uploaded: 0 };
  syncing = true;
  let uploaded = 0;
  let error = null;
  try {
    await ensureDevice();
    const deletes = (await getMeta('pendingDeletes')) || [];
    const stillPending = [];
    for (const id of deletes) {
      try {
        await deleteTripRemote(id);
      } catch (err) {
        if (err.status === 404) continue;
        stillPending.push(id);
        if (err.network) break;
      }
    }
    if (stillPending.length !== deletes.length) {
      await setMeta('pendingDeletes', stillPending);
    }

    const pendingChunks = await getPendingChunks();
    const savedTrips = new Set();
    for (const { id } of pendingChunks) {
      if (!navigator.onLine) break;
      const chunk = await getChunk(id);
      if (!chunk || chunk.uploadedAt) continue;
      try {
        if (!savedTrips.has(chunk.tripId)) {
          const trip = await getTrip(chunk.tripId);
          if (!trip) {
            await updateChunk(chunk.id, { blocked: true, error: 'Trajeto local não encontrado' });
            continue;
          }
          await pushTripRemote(trip);
          savedTrips.add(chunk.tripId);
        }
        await ingestChunk(chunk.tripId, chunk);
        const uploadedAt = Date.now();
        await updateChunk(chunk.id, {
          uploadedAt,
          error: null,
          attempts: (chunk.attempts || 0) + 1,
        });
        await removeChunkFile(chunk.tripId, chunk.id);
        uploaded += 1;
        onProgress?.({ type: 'uploaded', chunk, uploaded });
      } catch (err) {
        error = err;
        const attempts = (chunk.attempts || 0) + 1;
        const permanent = err.status && err.status >= 400 && err.status < 500
          && ![401, 408, 425, 429].includes(err.status);
        if (permanent) {
          await updateChunk(chunk.id, { blocked: true, error: err.message, attempts });
          onProgress?.({ type: 'blocked', chunk, error: err });
        } else {
          await updateChunk(chunk.id, { error: err.message, attempts });
          onProgress?.({ type: 'error', chunk, error: err });
        }
        break;
      }
    }
    return { uploaded, error };
  } catch (err) {
    error = err;
    return { uploaded, error };
  } finally {
    syncing = false;
  }
}

export function isSyncing() {
  return syncing;
}
