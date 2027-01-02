// Fotos do comando FOTO: captura das câmeras e armazenamento no aparelho.
// Banco próprio: não mexe na versão do banco dos trajetos.
const DB_NAME = 'veloff-photos';
const SETTLE_MS = 700;
const FRAME_TIMEOUT_MS = 6000;
let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const store = req.result.createObjectStore('photos', { keyPath: 'id' });
      store.createIndex('tripId', 'tripId', { unique: false });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
  });
  return dbPromise;
}

async function run(mode, work) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('photos', mode);
    const req = work(tx.objectStore('photos'));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

const newestFirst = (rows) => rows.sort((a, b) => b.t - a.t);

export async function addPhoto(photo) {
  await run('readwrite', (store) => store.put(photo));
}

export async function getPhoto(id) {
  return run('readonly', (store) => store.get(id));
}

export async function getAllPhotos() {
  return newestFirst(await run('readonly', (store) => store.getAll()));
}

export async function getTripPhotos(tripId) {
  return newestFirst(await run('readonly', (store) => store.index('tripId').getAll(tripId)));
}

export async function deletePhoto(id) {
  await run('readwrite', (store) => store.delete(id));
}

// Trajeto excluído: as fotos continuam na galeria, sem o vínculo.
export async function detachTripPhotos(tripId) {
  const photos = await getTripPhotos(tripId);
  await run('readwrite', (store) => {
    for (const photo of photos) store.put({ ...photo, tripId: null });
  });
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function toJpeg(source, width, height, quality) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d').drawImage(source, 0, 0, width, height);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('A câmera não gerou imagem'))), 'image/jpeg', quality);
  });
}

// Tira uma foto de um vídeo já aberto, sem parar a câmera de quem o abriu.
export async function grabFrame(stream, settleMs = 0) {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  try {
    await Promise.race([
      video.play(),
      wait(FRAME_TIMEOUT_MS).then(() => { throw new Error('A câmera não respondeu'); }),
    ]);
    // A câmera recém-aberta começa escura: espera a exposição ajustar.
    if (settleMs) await wait(settleMs);
    const { videoWidth: width, videoHeight: height } = video;
    if (!width || !height) throw new Error('A câmera não respondeu');
    const scale = 320 / Math.max(width, height);
    const blob = await toJpeg(video, width, height, 0.88);
    const thumb = await toJpeg(video, Math.round(width * scale), Math.round(height * scale), 0.7);
    return { blob, thumb, width, height };
  } finally {
    video.srcObject = null;
  }
}

// Abre a câmera pedida, fotografa e fecha. facing: 'environment' (traseira) ou 'user' (frontal).
export async function capturePhoto(facing) {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { exact: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } },
    audio: false,
  });
  try {
    return await grabFrame(stream, SETTLE_MS);
  } finally {
    stream.getTracks().forEach((track) => track.stop());
  }
}

export { SETTLE_MS };
