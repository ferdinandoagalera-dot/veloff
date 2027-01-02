const DB_NAME = 'veloff';
const DB_VERSION = 1;
let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains('trips')) {
        db.createObjectStore('trips', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('points')) {
        const store = db.createObjectStore('points', { keyPath: ['tripId', 'seq'] });
        store.createIndex('tripId', 'tripId', { unique: false });
      }
      if (!db.objectStoreNames.contains('events')) {
        const store = db.createObjectStore('events', { keyPath: ['tripId', 'seq'] });
        store.createIndex('tripId', 'tripId', { unique: false });
      }
      if (!db.objectStoreNames.contains('chunks')) {
        const store = db.createObjectStore('chunks', { keyPath: 'id' });
        store.createIndex('tripId', 'tripId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Falha ao abrir IndexedDB'));
  });
  return dbPromise;
}

function done(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Falha no IndexedDB'));
    tx.onabort = () => reject(tx.error || new Error('Transação abortada'));
  });
}

function request(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getMeta(key) {
  const db = await openDb();
  const tx = db.transaction('meta', 'readonly');
  const row = await request(tx.objectStore('meta').get(key));
  return row ? row.value : undefined;
}

export async function setMeta(key, value) {
  const db = await openDb();
  const tx = db.transaction('meta', 'readwrite');
  tx.objectStore('meta').put({ key, value });
  await done(tx);
}

export async function putTrip(trip) {
  const db = await openDb();
  const tx = db.transaction('trips', 'readwrite');
  tx.objectStore('trips').put(trip);
  await done(tx);
}

export async function getTrip(id) {
  const db = await openDb();
  const tx = db.transaction('trips', 'readonly');
  return (await request(tx.objectStore('trips').get(id))) || null;
}

export async function getAllTrips() {
  const db = await openDb();
  const tx = db.transaction('trips', 'readonly');
  const trips = await request(tx.objectStore('trips').getAll());
  return trips.sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0));
}

export async function addPoints(tripId, points) {
  if (!points.length) return;
  const db = await openDb();
  const tx = db.transaction('points', 'readwrite');
  const store = tx.objectStore('points');
  for (const p of points) store.put({ ...p, tripId });
  await done(tx);
}

export async function addEvents(tripId, events) {
  if (!events.length) return;
  const db = await openDb();
  const tx = db.transaction('events', 'readwrite');
  const store = tx.objectStore('events');
  for (const e of events) store.put({ ...e, tripId });
  await done(tx);
}

export async function deleteEvent(tripId, seq) {
  const db = await openDb();
  const tx = db.transaction('events', 'readwrite');
  tx.objectStore('events').delete([tripId, seq]);
  await done(tx);
}

export async function getPoints(tripId) {
  const db = await openDb();
  const tx = db.transaction('points', 'readonly');
  const index = tx.objectStore('points').index('tripId');
  const rows = await request(index.getAll(IDBKeyRange.only(tripId)));
  return rows.sort((a, b) => a.seq - b.seq);
}

export async function getEvents(tripId) {
  const db = await openDb();
  const tx = db.transaction('events', 'readonly');
  const index = tx.objectStore('events').index('tripId');
  const rows = await request(index.getAll(IDBKeyRange.only(tripId)));
  return rows.sort((a, b) => a.seq - b.seq);
}

export async function getTripData(tripId) {
  const [points, events] = await Promise.all([getPoints(tripId), getEvents(tripId)]);
  return { points, events };
}

// Blocos ainda não enviados, em memória e sem o texto: o estado do envio é consultado a cada poucos segundos
// e ler todos os blocos do banco travava a tela com histórico grande.
let unsentPromise = null;

function unsentEntry({ id, tripId, blocked, error, createdAt, order }) {
  return { id, tripId, blocked: Boolean(blocked), error: error || null, createdAt, order };
}

function unsentMap() {
  unsentPromise ||= (async () => {
    const db = await openDb();
    const map = new Map();
    await new Promise((resolve, reject) => {
      const req = db.transaction('chunks', 'readonly').objectStore('chunks').openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return resolve();
        if (!cursor.value.uploadedAt) map.set(cursor.value.id, unsentEntry(cursor.value));
        cursor.continue();
      };
      req.onerror = () => reject(req.error);
    });
    return map;
  })().catch((err) => {
    unsentPromise = null;
    throw err;
  });
  return unsentPromise;
}

async function trackUnsent(chunk) {
  const map = await unsentMap();
  if (chunk.uploadedAt) map.delete(chunk.id);
  else map.set(chunk.id, unsentEntry(chunk));
}

export async function getUnsentChunks() {
  return [...(await unsentMap()).values()];
}

export async function putChunk(chunk) {
  const db = await openDb();
  const tx = db.transaction('chunks', 'readwrite');
  tx.objectStore('chunks').put(chunk);
  await done(tx);
  await trackUnsent(chunk);
}

export async function updateChunk(id, patch) {
  const db = await openDb();
  const tx = db.transaction('chunks', 'readwrite');
  const store = tx.objectStore('chunks');
  const current = await request(store.get(id));
  if (!current) {
    await done(tx);
    return null;
  }
  const next = { ...current, ...patch };
  store.put(next);
  await done(tx);
  await trackUnsent(next);
  return next;
}

export async function getChunk(id) {
  const db = await openDb();
  const tx = db.transaction('chunks', 'readonly');
  return (await request(tx.objectStore('chunks').get(id))) || null;
}

// Só os identificadores, na ordem de envio; o texto é lido bloco a bloco com getChunk.
export async function getPendingChunks() {
  return (await getUnsentChunks())
    .filter((c) => !c.blocked)
    .sort((a, b) => (a.createdAt - b.createdAt) || (a.order - b.order));
}

export async function getChunksByTrip(tripId) {
  const db = await openDb();
  const tx = db.transaction('chunks', 'readonly');
  const index = tx.objectStore('chunks').index('tripId');
  const rows = await request(index.getAll(IDBKeyRange.only(tripId)));
  return rows.sort((a, b) => (a.createdAt - b.createdAt) || (a.order - b.order));
}

export async function deleteTripLocal(tripId) {
  const db = await openDb();
  const tx = db.transaction(['trips', 'points', 'events', 'chunks'], 'readwrite');
  tx.objectStore('trips').delete(tripId);
  const points = tx.objectStore('points');
  const events = tx.objectStore('events');
  const chunks = tx.objectStore('chunks');
  const pIndex = points.index('tripId');
  const eIndex = events.index('tripId');
  const cIndex = chunks.index('tripId');
  const pKeys = await request(pIndex.getAllKeys(IDBKeyRange.only(tripId)));
  const eKeys = await request(eIndex.getAllKeys(IDBKeyRange.only(tripId)));
  const cKeys = await request(cIndex.getAllKeys(IDBKeyRange.only(tripId)));
  for (const key of pKeys) points.delete(key);
  for (const key of eKeys) events.delete(key);
  for (const key of cKeys) chunks.delete(key);
  await done(tx);
  const unsent = await unsentMap();
  for (const key of cKeys) unsent.delete(key);
  await removeTripDir(tripId);
}

async function outboxBase(create = false) {
  if (!navigator.storage?.getDirectory) return null;
  try {
    const root = await navigator.storage.getDirectory();
    return await root.getDirectoryHandle('veloff-outbox', { create });
  } catch {
    return null;
  }
}

export async function writeChunkFile(tripId, chunkId, text) {
  try {
    const base = await outboxBase(true);
    if (!base) return false;
    const dir = await base.getDirectoryHandle(tripId, { create: true });
    const handle = await dir.getFileHandle(chunkId, { create: true });
    const writable = await handle.createWritable();
    await writable.write(text);
    await writable.close();
    return true;
  } catch {
    return false;
  }
}

export async function removeChunkFile(tripId, chunkId) {
  try {
    const base = await outboxBase(false);
    if (!base) return;
    const dir = await base.getDirectoryHandle(tripId, { create: false });
    await dir.removeEntry(chunkId);
  } catch {
    /* arquivo pode não existir */
  }
}

export async function removeTripDir(tripId) {
  try {
    const base = await outboxBase(false);
    if (!base) return;
    await base.removeEntry(tripId, { recursive: true });
  } catch {
    /* diretório pode não existir */
  }
}

export async function storageEstimate() {
  try {
    if (navigator.storage?.estimate) return await navigator.storage.estimate();
  } catch {
    /* ignore */
  }
  return null;
}
