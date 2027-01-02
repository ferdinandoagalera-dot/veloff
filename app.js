import {
  clamp, clampNum, fmt1, fmt2, fmtInt, fmtDuration, fmtDistance, fmtEta, fmtShortClock,
  fmtDateTime, escapeHtml, uuid, debounce, haversine, bearing, normHeading,
  progressOnRoute, straightProgress, estimateEta, downsampleRoute, tripTxtHeader, exportTripCsv,
  downloadBlob, timestampSlug,
} from './js/util.js';
import {
  getMeta, setMeta, putTrip, getTrip, getAllTrips, addPoints, addEvents, getTripData,
  getUnsentChunks, getChunksByTrip, putChunk, updateChunk, deleteTripLocal, writeChunkFile,
  removeChunkFile, storageEstimate, deleteEvent,
} from './js/store.js';
import {
  ensureDevice, apiAuth, pushTripRemote, fetchRemoteTrips, fetchRemoteTrip, deleteTripRemote,
  createShare, revokeShare, reverseGeocode, reverseStreet, searchPlaces, requestRoute, postLiveState, postVideoStatus,
  queueTripDeletion, getOutboxStatus, syncPending,
} from './js/api.js';
import { AudioAlerts } from './js/audio.js';
import { odometerStep } from './js/odometer.js';
import {
  offlineVoiceStatus, offlineVoiceProgress, onOfflineVoiceStatus, offlineVoiceSupported, loadOfflineVoice, listenOffline,
} from './js/voice-offline.js';
import { VOICE_COMMANDS, VOICE_WORDS } from './js/voice-words.js';
import {
  addPhoto, getPhoto, getAllPhotos, getTripPhotos, deletePhoto, detachTripPhotos, capturePhoto, grabFrame, SETTLE_MS,
} from './js/photos.js';
import { startTour, endTour, tourSeen, showWelcome, welcomeSeen } from './js/tour.js';
import {
  MOVE_KMH, STOP_KMH, STOP_TOLERANCE_MS, initStages, ensureStages, applyStageFix, checkStageTimer,
  decideStage, pauseStages, resumeStages, finishStages, markBackground, updateBackgroundSnapshot,
  reconcileBackground, stopCountdownInfo, stageSummary, openStopOf, stageStopGroups, sortedStops, sortedStages,
} from './js/stages.js';

const $id = (id) => document.getElementById(id);
const audio = new AudioAlerts();

// Som leve em todo toque de botão ou área clicável (inclusive para expandir painéis).
document.addEventListener('pointerdown', (e) => {
  const target = e.target?.closest?.('button, [role="button"], .speed-tap, summary, select');
  if (!target || target.disabled || target.getAttribute('aria-disabled') === 'true') return;
  muteMicFor(150);
  audio.unlock().then(() => audio.tap());
}, { passive: true, capture: true });
const root = document.documentElement;
const APP_BASE = location.pathname === '/veloff' || location.pathname.startsWith('/veloff/') ? '/veloff' : '';

const el = {
  installBtn: $id('installBtn'),
  dataPanelBtn: $id('dataPanelBtn'),
  camBtn: $id('camBtn'),
  historyBtn: $id('historyBtn'),
  settingsBtn: $id('settingsBtn'),
  fullscreenBtn: $id('fullscreenBtn'),
  gpsStatusBtn: $id('gpsStatusBtn'),
  cityPill: $id('cityPill'),
  syncPill: $id('syncPill'),
  micPill: $id('micPill'),
  kmPill: $id('kmPill'),
  kmValue: $id('kmValue'),
  speedStage: $id('speedStage'),
  speedTap: $id('speedTap'),
  speedValue: $id('speedValue'),
  speakNumBtn: $id('speakNumBtn'),
  speakStepInput: $id('speakStepInput'),
  focusPlate: $id('focusPlate'),
  speedStage: $id('speedStage'),
  speedMs: $id('speedMs'),
  peakBadge: $id('peakBadge'),
  gaugeWrap: $id('gaugeWrap'),
  gaugeTicks: $id('gaugeTicks'),
  gaugeProgress: $id('gaugeProgress'),
  gaugeNeedle: $id('gaugeNeedle'),
  gaugeTip: $id('gaugeTip'),
  peakMarker: $id('peakMarker'),
  compass: document.querySelector('.compass'),
  compassArrow: $id('compassArrow'),
  headingText: $id('headingText'),
  speedTest: $id('speedTest'),
  speedTestInput: $id('speedTestInput'),
  speedTestClear: $id('speedTestClear'),
  geoStatusBox: $id('geoStatusBox'),
  geoSecureNote: $id('geoSecureNote'),
  geoRetryBtn: $id('geoRetryBtn'),
  dataPanel: $id('dataPanel'),
  dataCloseBtn: $id('dataCloseBtn'),
  statTimeVal: $id('statTimeVal'),
  statDistVal: $id('statDistVal'),
  statDistUnit: $id('statDistUnit'),
  statAvgVal: $id('statAvgVal'),
  statAvgMoveVal: $id('statAvgMoveVal'),
  statMaxVal: $id('statMaxVal'),
  statMovingVal: $id('statMovingVal'),
  statAltVal: $id('statAltVal'),
  statAccVal: $id('statAccVal'),
  elevUp: $id('elevUp'),
  elevDown: $id('elevDown'),
  elevMax: $id('elevMax'),
  elevMin: $id('elevMin'),
  spark: $id('spark'),
  route: $id('route'),
  routePoints: $id('routePoints'),
  recordCard: $id('recordCard'),
  recordSpeed: $id('recordSpeed'),
  recordInfo: $id('recordInfo'),
  copyRecordBtn: $id('copyRecordBtn'),
  mapRecordLink: $id('mapRecordLink'),
  camWindow: $id('camWindow'),
  camVideo: $id('camVideo'),
  camStatus: $id('camStatus'),
  whipReply: $id('whipReply'),
  camToggleBtn: $id('camToggleBtn'),
  camFlipBtn: $id('camFlipBtn'),
  camCloseBtn: $id('camCloseBtn'),
  camLiveBtn: $id('camLiveBtn'),
  camServices: $id('camServices'),
  whipPreviewCanvas: $id('whipPreviewCanvas'),
  whipUrlInput: $id('whipUrlInput'),
  whipSourceSelect: $id('whipSourceSelect'),
  whipToggleBtn: $id('whipToggleBtn'),
  whipStatus: $id('whipStatus'),
  configPanel: $id('configPanel'),
  configCloseBtn: $id('configCloseBtn'),
  carStatus: $id('carStatus'),
  brightnessToggle: $id('brightnessToggle'),
  liveBadge: $id('liveBadge'),
  liveBanner: $id('liveBanner'),
  tourBtn: $id('tourBtn'),
  brandMark: $id('brandMark'),
  emergencyPin: $id('emergencyPin'),
  plateInput: $id('plateInput'),
  dataPanelOpenCheck: $id('dataPanelOpenCheck'),
  gaugeGallery: $id('gaugeGallery'),
  appearanceBtn: $id('appearanceBtn'),
  gaugeMaxInput: $id('gaugeMaxInput'),
  band1Input: $id('band1Input'),
  band2Input: $id('band2Input'),
  band3Input: $id('band3Input'),
  tripStrip: $id('tripStrip'),
  tripNameMini: $id('tripNameMini'),
  tripStatusMini: $id('tripStatusMini'),
  tripDestMini: $id('tripDestMini'),
  tripRemainMini: $id('tripRemainMini'),
  tripProgressWrap: $id('tripProgressWrap'),
  tripProgressBar: $id('tripProgressBar'),
  tripEtaMini: $id('tripEtaMini'),
  tripElapsedMini: $id('tripElapsedMini'),
  tripCityMini: $id('tripCityMini'),
  hudHint: $id('hudHint'),
  audioBanner: $id('audioBanner'),
  visibilityRail: $id('visibilityRail'),
  visTrack: $id('visTrack'),
  visFill: $id('visFill'),
  visThumb: $id('visThumb'),
  visValue: $id('visValue'),
  overlay: $id('overlay'),
  startSheet: $id('startSheet'),
  tripNameInput: $id('tripNameInput'),
  destInput: $id('destInput'),
  destVoiceBtn: $id('destVoiceBtn'),
  destVoiceHint: $id('destVoiceHint'),
  destClearBtn: $id('destClearBtn'),
  destResults: $id('destResults'),
  destSelected: $id('destSelected'),
  destVoiceModal: $id('destVoiceModal'),
  destVoiceCloseBtn: $id('destVoiceCloseBtn'),
  destVoiceKicker: $id('destVoiceKicker'),
  destVoiceTitle: $id('destVoiceTitle'),
  destVoiceText: $id('destVoiceText'),
  destVoiceStatus: $id('destVoiceStatus'),
  destVoiceResults: $id('destVoiceResults'),
  destVoiceRetryBtn: $id('destVoiceRetryBtn'),
  destVoiceConfirmBtn: $id('destVoiceConfirmBtn'),
  liveCheck: $id('liveCheck'),
  startError: $id('startError'),
  startTripBtn: $id('startTripBtn'),
  startVideoBtn: $id('startVideoBtn'),
  startSheet: $id('startSheet'),
  destVoiceSkipBtn: $id('destVoiceSkipBtn'),
  stageDecisionModal: $id('stageDecisionModal'),
  stageDecisionStatus: $id('stageDecisionStatus'),
  stageNewBtn: $id('stageNewBtn'),
  stagePauseBtn: $id('stagePauseBtn'),
  stageEndBtn: $id('stageEndBtn'),
  voiceMenuModal: $id('voiceMenuModal'),
  voiceMenuStatus: $id('voiceMenuStatus'),
  voiceMenuTranscript: $id('voiceMenuTranscript'),
  voiceMenuEndBtn: $id('voiceMenuEndBtn'),
  voiceMenuPauseBtn: $id('voiceMenuPauseBtn'),
  voiceMenuVideoBtn: $id('voiceMenuVideoBtn'),
  voiceMenuPointBtn: $id('voiceMenuPointBtn'),
  voiceMenuCloseBtn: $id('voiceMenuCloseBtn'),
  voiceMenuPhotoBtn: $id('voiceMenuPhotoBtn'),
  photoBtn: $id('photoBtn'),
  photoFx: $id('photoFx'),
  photoFlash: $id('photoFlash'),
  photoStatus: $id('photoStatus'),
  voiceCommandsCheck: $id('voiceCommandsCheck'),
  voiceEngineInfo: $id('voiceEngineInfo'),
  stopCountdown: $id('stopCountdown'),
  stopCountdownText: $id('stopCountdownText'),
  tripSheet: $id('tripSheet'),
  tripSheetKicker: $id('tripSheetKicker'),
  tripSheetTitle: $id('tripSheetTitle'),
  sheetTripStatus: $id('sheetTripStatus'),
  pauseBtn: $id('pauseBtn'),
  markBtn: $id('markBtn'),
  finishBtn: $id('finishBtn'),
  sheetProgress: $id('sheetProgress'),
  shareBox: $id('shareBox'),
  sheetReminders: $id('sheetReminders'),
  openDetailFromSheetBtn: $id('openDetailFromSheetBtn'),
  soundCheck: $id('soundCheck'),
  voiceCheck: $id('voiceCheck'),
  volumeValue: $id('volumeValue'),
  volumeRange: $id('volumeRange'),
  testVoiceBtn: $id('testVoiceBtn'),
  overspeedInput: $id('overspeedInput'),
  overspeedAlertCheck: $id('overspeedAlertCheck'),
  alwaysRedCheck: $id('alwaysRedCheck'),
  checklistEditor: $id('checklistEditor'),
  addChecklistBtn: $id('addChecklistBtn'),
  checklistModal: $id('checklistModal'),
  checklistCard: $id('checklistCard'),
  checklistCloseBtn: $id('checklistCloseBtn'),
  checklistSteps: $id('checklistSteps'),
  checklistProgressBar: $id('checklistProgressBar'),
  checklistStatus: $id('checklistStatus'),
  checklistDoneBtn: $id('checklistDoneBtn'),
  reminderEditor: $id('reminderEditor'),
  addReminderBtn: $id('addReminderBtn'),
  liveDefaultCheck: $id('liveDefaultCheck'),
  skipVideoCheck: $id('skipVideoCheck'),
  storageInfo: $id('storageInfo'),
  settingsError: $id('settingsError'),
  saveSettingsBtn: $id('saveSettingsBtn'),
  summarySheet: $id('summarySheet'),
  summaryTitle: $id('summaryTitle'),
  summaryStats: $id('summaryStats'),
  summarySync: $id('summarySync'),
  summaryOpenDetailBtn: $id('summaryOpenDetailBtn'),
  summaryExportCsvBtn: $id('summaryExportCsvBtn'),
  summaryExportTxtBtn: $id('summaryExportTxtBtn'),
  historyPanel: $id('historyPanel'),
  historyBackBtn: $id('historyBackBtn'),
  historyTitle: $id('historyTitle'),
  historyRefreshBtn: $id('historyRefreshBtn'),
  historyBody: $id('historyBody'),
  toast: $id('toast'),
};

const DEFAULT_CHECKLIST = [
  { id: 'farol', label: 'Farol ligado' },
  { id: 'cinto', label: 'Cinto de segurança afivelado' },
];
const DEFAULT_REMINDERS = [
  { id: 'agua', label: 'Beber água', afterMin: 60, repeatMin: 60 },
  { id: 'pausa', label: 'Fazer uma pausa', afterMin: 120, repeatMin: 0 },
];
const SPEED_FONT_IDS = ['digital', 'birch', 'rockwell', 'classica', 'slab'];
const GAUGE_STYLES = {
  neon: {
    name: 'Neon', desc: 'Padrão atual',
    step: 10, major: 50, label: 50,
    baseColor: '#00f5ff', baseGlow: 'rgba(0, 245, 255, 0.55)',
  },
  classic: {
    name: 'Clássico', desc: 'Analógico branco',
    step: 5, major: 20, label: 20,
    baseColor: '#f5f7ff', baseGlow: 'rgba(255, 255, 255, 0.35)',
  },
  sport: {
    name: 'Esportivo', desc: 'Vermelho racing',
    step: 10, major: 20, label: 20,
    baseColor: '#fff1f1', baseGlow: 'rgba(255, 80, 80, 0.5)',
  },
  vintage: {
    name: 'Vintage', desc: 'Âmbar retrô',
    step: 5, major: 20, label: 20,
    baseColor: '#ffd89a', baseGlow: 'rgba(255, 170, 60, 0.5)',
  },
  ocean: {
    name: 'Azul', desc: 'Aço azul',
    step: 10, major: 20, label: 20,
    baseColor: '#cfeaff', baseGlow: 'rgba(90, 180, 255, 0.55)',
  },
  minimal: {
    name: 'Minimal', desc: 'Clean branco',
    step: 10, major: 20, label: 20,
    baseColor: '#f7f9ff', baseGlow: 'rgba(255, 255, 255, 0.3)',
  },
};
const DEFAULT_SETTINGS = {
  profileName: '',
  plate: '',
  visibility: 55,
  speedFont: 'digital',
  gaugeStyle: 'neon',
  gaugeScenario: null,
  sound: true,
  voice: true,
  volume: 0.8,
  speakStepKmh: 5,
  speakNumber: false,
  overspeedLimit: 120,
  overspeedAlert: true,
  alwaysRed: false,
  checklist: DEFAULT_CHECKLIST,
  reminders: DEFAULT_REMINDERS,
  liveDefault: true,
  skipVideoAuto: false,
  dataPanelOpen: false,
  brightnessShown: false,
  gaugeMax: 200,
  colorBands: { green: 60, orange: 110, magenta: 160 },
};
const SETTINGS_KEY = 'veloff.user.local.settings';
const MAX_TRACK = 20000;
const ACCEPT_ACCURACY = 60;
const MOVING_SPEED = 2;
const SVG_NS = 'http://www.w3.org/2000/svg';
const CX = 160;
const CY = 160;
const ARC_R = 112;
const HISTORY_MS = 60000;

function normalizeBands(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const green = clamp(Number.isFinite(Number(src.green)) ? Number(src.green) : 60, 20, 300);
  const orange = Math.max(green + 5, clamp(Number.isFinite(Number(src.orange)) ? Number(src.orange) : 110, 20, 350));
  const magenta = Math.max(orange + 5, clamp(Number.isFinite(Number(src.magenta)) ? Number(src.magenta) : 160, 20, 400));
  return { green, orange, magenta };
}

function normalizeSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const num = (v, def, min, max) => (Number.isFinite(v) ? clamp(v, min, max) : def);
  const checklist = Array.isArray(src.checklist)
    ? src.checklist
      .map((it, i) => ({
        id: String(it?.id || `chk-${i}-${Date.now()}`).slice(0, 60),
        label: String(it?.label || '').trim().slice(0, 120),
      }))
      .filter((it) => it.label)
    : DEFAULT_CHECKLIST.map((it) => ({ ...it }));
  const reminders = Array.isArray(src.reminders)
    ? src.reminders
      .map((it, i) => ({
        id: String(it?.id || `rem-${i}-${Date.now()}`).slice(0, 60),
        label: String(it?.label || '').trim().slice(0, 120),
        afterMin: Number.isFinite(Number(it?.afterMin)) ? clamp(Number(it.afterMin), 1, 1440) : 60,
        repeatMin: Number.isFinite(Number(it?.repeatMin)) ? clamp(Number(it.repeatMin), 0, 1440) : 0,
      }))
      .filter((it) => it.label)
    : DEFAULT_REMINDERS.map((it) => ({ ...it }));
  return {
    profileName: String(src.profileName || '').trim().slice(0, 60),
    plate: String(src.plate || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8),
    visibility: num(Number(src.visibility), 55, 0, 100),
    speedFont: SPEED_FONT_IDS.includes(src.speedFont) ? src.speedFont : 'digital',
    gaugeStyle: GAUGE_STYLES[src.gaugeStyle] ? src.gaugeStyle : 'neon',
    gaugeScenario: typeof src.gaugeScenario === 'string' ? src.gaugeScenario.replace(/[^A-Za-z0-9._-]/g, '') : null,
    sound: src.sound !== false,
    voice: src.voice !== false,
    voiceCommands: src.voiceCommands !== false,
    volume: num(Number(src.volume), 0.8, 0, 1),
    speakStepKmh: num(Number(src.speakStepKmh), 5, 0, 100),
    speakNumber: src.speakNumber === true,
    overspeedLimit: num(Number(src.overspeedLimit), 120, 0, 400),
    overspeedAlert: src.overspeedAlert !== false,
    alwaysRed: src.alwaysRed === true,
    checklist,
    reminders,
    liveDefault: src.liveDefault !== false,
    skipVideoAuto: src.skipVideoAuto === true,
    dataPanelOpen: src.dataPanelOpen === true,
    brightnessShown: src.brightnessShown === true,
    gaugeMax: num(Number(src.gaugeMax), 200, 120, 400),
    colorBands: normalizeBands(src.colorBands),
  };
}

const state = {
  settings: normalizeSettings(null),
  initialized: false,
  netOnline: navigator.onLine,
  speed: {
    has: false,
    smoothed: 0,
    lastFix: null,
    // Última posição recebida e a hora em que chegou; não zera ao pausar (vigia do GPS e fotos).
    lastSeenFix: null,
    lastSeenAt: 0,
    heading: null,
    currentAlt: null,
    currentAcc: null,
  },
  // Última posição somada ao hodômetro (js/odometer.js).
  odoAnchor: null,
  lastMovingAt: 0,
  overspeed: false,
  testSpeed: null,
  geoBlocked: false,
  focusMode: false,
  lastOverspeedAlertAt: 0,
  maxSpeed: 0,
  maxPos: null,
  maxTime: 0,
  altitude: { min: null, max: null, up: 0, down: 0, last: null },
  history: [],
  kmTodayBase: 0,
  kmTodayDay: '',
  camStream: null,
  camFacing: 'environment',
  whip: {
    phase: 'idle',
    source: null,
    pc: null,
    resourceUrl: null,
    mediaStream: null,
    broadcastStream: null,
    extraAudio: null,
    trackEndHandler: null,
    composer: null,
  },
  watchId: null,
  watchStartedAt: 0,
  wakeLock: null,
  activeTrip: null,
  stageDecisionOpen: false,
  returnReconcileTimer: null,
  activePoints: [],
  activeEvents: [],
  pendingRecords: [],
  nextSeq: 1,
  chunkOrder: 1,
  lastFlush: 0,
  lastTripPersist: 0,
  lastLivePush: 0,
  lastSyncStatusUpdate: 0,
  lastCityCheck: null,
  cityCandidate: null,
  cityBusy: false,
  currentCity: null,
  destResults: [],
  searchSeq: 0,
  selectedDestination: null,
  syncPromise: null,
  flushBusy: false,
  persistBusy: false,
  historyView: 'list',
  historyTripId: null,
  historyTrips: [],
  detailData: null,
  detailMap: null,
  detailStopMarkers: null,
  detailMapBounds: null,
  detailLoading: false,
  summaryData: null,
  reminderSavePending: false,
};

let toastTimer = null;
let bannerTimer = null;
let lastRecordToast = 0;
let deferredPrompt = null;
let startTripBusy = false;
let activeSheetId = null;
let checklistRun = 0;
let checklistTimers = [];

const toRad = (d) => (d * Math.PI) / 180;

function showToast(msg, ms = 2600, tone = '') {
  if (!msg) return;
  el.toast.textContent = msg;
  el.toast.classList.toggle('toast-alert', tone === 'alert');
  el.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove('show'), ms);
}

function showBanner(text, ms = 5000) {
  if (!text) return;
  el.audioBanner.textContent = text;
  el.audioBanner.classList.remove('hidden');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => el.audioBanner.classList.add('hidden'), ms);
}

function vibrate(pattern) {
  if (navigator.vibrate) {
    try { navigator.vibrate(pattern); } catch { /* ignore */ }
  }
}

function announce(text, { kind = 'alert', interrupt = false } = {}) {
  if (!text) return;
  showBanner(text, Math.max(4800, Math.min(10000, text.length * 75)));
  const volume = state.settings.volume;
  if (volume <= 0) return;
  // O som do app sai pelo alto-falante: silencia o microfone da transmissão enquanto toca (evita eco).
  if (state.settings.sound) { muteMicFor(700); audio.chime(kind, volume); }
  if (state.settings.voice) { muteMicFor(text.length * 90 + 600); audio.speak(text, { volume, interrupt }); }
}

function setGps(status, text) {
  const btn = el.gpsStatusBtn;
  if (!btn) return;
  const level = status === 'ok' ? 'gps-ok' : status === 'err' ? 'gps-err' : status === 'warn' ? 'gps-warn' : 'gps-idle';
  btn.classList.remove('gps-ok', 'gps-err', 'gps-warn', 'gps-idle');
  btn.classList.add(level);
  btn.title = `${text} — toque para detalhes`;
  btn.setAttribute('aria-label', `Estado do GPS: ${text}. Toque para detalhes`);
}

function displaySpeedKmh() {
  return state.testSpeed != null ? state.testSpeed : state.speed.smoothed;
}

function refreshSpeedDisplay() {
  const kmh = displaySpeedKmh();
  renderSpeed(kmh);
  updateSpeedAppearance(kmh);
}

function updateNet() {
  state.netOnline = navigator.onLine;
  const on = state.netOnline;
  // Indicador do rodapé: só internet. Vermelho = sem internet (ligue e verifique); verde = conectado.
  el.syncPill?.classList.toggle('is-red', !on);
  el.syncPill?.classList.toggle('is-green', on);
  el.syncPill?.setAttribute('aria-label', on ? 'Internet conectada' : 'Sem internet');
}

function autoTripName(ms = Date.now()) {
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `Trajeto ${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function stripRuntime(trip) {
  const copy = JSON.parse(JSON.stringify(trip));
  for (const key of Object.keys(copy)) {
    if (key.startsWith('_')) delete copy[key];
  }
  return copy;
}

function tripElapsed(trip) {
  if (!trip) return 0;
  if (trip.status === 'active') {
    return (trip.activeMs || 0) + Math.max(0, Date.now() - (trip.resumeAt || Date.now()));
  }
  return trip.elapsedMs ?? trip.activeMs ?? 0;
}

function touchTiming(trip) {
  if (!trip || trip.status !== 'active') return;
  const elapsed = tripElapsed(trip);
  trip.activeMs = elapsed;
  trip.elapsedMs = elapsed;
  trip.resumeAt = Date.now();
}

function tripAvg(trip) {
  const elapsed = tripElapsed(trip);
  return elapsed > 1000 ? (trip.distanceM / (elapsed / 1000)) * 3.6 : 0;
}

function shareUrl(token) {
  if (!token) return '';
  if (location.protocol === 'http:' || location.protocol === 'https:') return `${location.origin}${APP_BASE}/live/${token}`;
  return `${APP_BASE}/live/${token}`;
}

function shareIsActive(trip) {
  if (!trip?.shareToken) return false;
  if (trip.shareExpiresAt && trip.shareExpiresAt <= Date.now()) return false;
  return true;
}

/* ---------- Visibilidade ---------- */

function applyVisibility(value, persist = true) {
  const v = clamp(Number(value) || 0, 0, 100);
  root.style.setProperty('--vis-scale', (0.9 + (0.32 * v) / 100).toFixed(3));
  document.body.classList.toggle('sun-mode', v >= 72);
  el.visFill.style.width = `${v}%`;
  el.visThumb.style.left = `${v}%`;
  el.visValue.textContent = String(Math.round(v));
  el.visibilityRail.setAttribute('aria-valuenow', String(Math.round(v)));
  state.settings.visibility = v;
  if (persist) persistSettingsSoon();
}

function loadSettingsLocal() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* ignore */ }
  return null;
}

function saveSettingsLocal(settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}

const persistSettingsSoon = debounce(() => {
  saveSettingsLocal(state.settings);
}, 250);

function visibilityFromPointer(clientX) {
  const rect = el.visTrack.getBoundingClientRect();
  const ratio = (clientX - rect.left) / Math.max(1, rect.width);
  return clamp(ratio * 100, 0, 100);
}

function bindVisibilityRail() {
  let dragging = false;
  el.visibilityRail.addEventListener('pointerdown', (e) => {
    if (e.button != null && e.button !== 0) return;
    dragging = true;
    e.preventDefault();
    try { el.visibilityRail.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    applyVisibility(visibilityFromPointer(e.clientX));
  });
  el.visibilityRail.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    e.preventDefault();
    applyVisibility(visibilityFromPointer(e.clientX));
  });
  const stop = () => { dragging = false; };
  el.visibilityRail.addEventListener('pointerup', stop);
  el.visibilityRail.addEventListener('pointercancel', stop);
  el.visibilityRail.addEventListener('keydown', (e) => {
    let next = state.settings.visibility;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') next += 5;
    else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') next -= 5;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = 100;
    else return;
    e.preventDefault();
    applyVisibility(next);
  });
}

/* ---------- Mostrador e aparência do velocímetro ---------- */

function applySpeedFont(fontId) {
  const id = SPEED_FONT_IDS.includes(fontId) ? fontId : 'digital';
  root.dataset.speedFont = id;
  document.querySelectorAll('[data-font-choice]').forEach((btn) => {
    const active = btn.dataset.fontChoice === id;
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}

function gaugeMax() {
  return clamp(Number(state.settings.gaugeMax) || 200, 120, 400);
}

function currentGaugeStyle() {
  return GAUGE_STYLES[state.settings.gaugeStyle] || GAUGE_STYLES.neon;
}

function applyGaugeStyle(styleId) {
  const id = GAUGE_STYLES[styleId] ? styleId : 'neon';
  root.dataset.gaugeStyle = id;
  document.querySelectorAll('[data-gauge-choice]').forEach((btn) => {
    btn.setAttribute('aria-pressed', btn.dataset.gaugeChoice === id ? 'true' : 'false');
  });
}

function miniGaugeSvg(styleId) {
  const style = GAUGE_STYLES[styleId];
  const max = 200;
  const cx = 60;
  const cy = 60;
  const rArc = 42;
  const parts = [];
  for (let i = 0; i * style.step <= max; i += 1) {
    const v = Math.min(max, i * style.step);
    const major = v % style.major === 0;
    const ang = toRad(135 + (270 * v) / max);
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    const rOuter = major ? 51 : 48;
    const rInner = 44;
    parts.push(`<line class="tick-line${major ? ' major' : ''}" x1="${(cx + cos * rOuter).toFixed(2)}" y1="${(cy + sin * rOuter).toFixed(2)}" x2="${(cx + cos * rInner).toFixed(2)}" y2="${(cy + sin * rInner).toFixed(2)}"/>`);
    if (v === max) break;
  }
  const frac = 0.58;
  const ang = toRad(135 + 270 * frac);
  const needleDeg = 270 * frac - 135;
  return `<svg class="gauge-mini" viewBox="0 0 120 120" data-gauge-style="${styleId}" aria-hidden="true">
    <defs>
      <linearGradient id="miniArc-${styleId}" x1="0%" y1="100%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#00f5ff"/><stop offset="55%" stop-color="#7b5cff"/><stop offset="100%" stop-color="#ff2bd6"/>
      </linearGradient>
    </defs>
    ${parts.join('')}
    <circle class="gauge-track" cx="${cx}" cy="${cy}" r="${rArc}" pathLength="100" transform="rotate(135 ${cx} ${cy})"/>
    <circle class="gauge-progress" cx="${cx}" cy="${cy}" r="${rArc}" pathLength="100" transform="rotate(135 ${cx} ${cy})" style="stroke-dasharray:75 100;stroke-dashoffset:${(75 * (1 - frac)).toFixed(2)}"/>
    <g class="gauge-needle" transform="rotate(${needleDeg} ${cx} ${cy})"><line x1="${cx}" y1="${cy + 9}" x2="${cx}" y2="${cy - 33}"/></g>
    <circle class="gauge-hub" cx="${cx}" cy="${cy}" r="5.5"/>
    <circle class="gauge-hub-core" cx="${cx}" cy="${cy}" r="2.2"/>
    <circle class="gauge-tip" cx="${(cx + Math.cos(ang) * rArc).toFixed(2)}" cy="${(cy + Math.sin(ang) * rArc).toFixed(2)}" r="2.4"/>
    <text class="gauge-mini-num" x="${cx}" y="${cy + 18}" text-anchor="middle">88</text>
  </svg>`;
}

function renderGaugeGallery() {
  if (!el.gaugeGallery) return;
  el.gaugeGallery.innerHTML = Object.entries(GAUGE_STYLES).map(([id, style]) => `
    <button class="gauge-option" type="button" data-gauge-choice="${id}" aria-pressed="false" title="${style.name} — ${style.desc}">
      ${miniGaugeSvg(id)}
      <span class="gauge-option-name">${style.name}</span>
      <span class="gauge-option-desc">${style.desc}</span>
    </button>
  `).join('');
}

/* ---------- Cenários de fundo do velocímetro (tela cheia) ---------- */
// Lista gerada pelo deploy a partir de site/assets/gif/*.webp (scenarios.json). Sem a lista: sem cenários.
// Thumbs estáticos ficam em site/assets/gif/thumbs/ (mesmo nome de arquivo).
let scenarioList = [];

function scenarioUrl(file) {
  return `${APP_BASE}/site/assets/gif/${encodeURIComponent(file)}`;
}

function scenarioThumbUrl(file) {
  return `${APP_BASE}/site/assets/gif/thumbs/${encodeURIComponent(file)}`;
}

function scenarioLabel(file) {
  return file.replace(/\.(webp|gif)$/i, '').replace(/[-_]+/g, ' ');
}

async function loadScenarios() {
  try {
    const r = await fetch(`${APP_BASE}/site/assets/gif/scenarios.json`, { cache: 'no-store' });
    const list = r.ok ? await r.json() : [];
    scenarioList = Array.isArray(list) ? list.filter((f) => typeof f === 'string' && /^[A-Za-z0-9._-]+\.webp$/i.test(f)) : [];
  } catch {
    scenarioList = [];
  }
  renderScenarioGallery();
  applyScenario(state.settings.gaugeScenario);
}

function renderScenarioGallery() {
  const host = document.getElementById('scenarioGallery');
  const cover = document.getElementById('scenarioCover');
  if (!host) return;
  if (cover) {
    cover.style.backgroundImage = scenarioList[0] ? `url("${scenarioUrl(scenarioList[0])}")` : 'none';
    cover.querySelector('span').textContent = scenarioList.length
      ? `${scenarioList.length} cenário(s) para o fundo em tela cheia`
      : 'Nenhum cenário publicado ainda';
  }
  const options = [
    { file: RANDOM_SCENARIO, name: 'Aleatório' },
    { file: '', name: 'Sem cenário' },
    ...scenarioList.map((f) => ({ file: f, name: scenarioLabel(f) })),
  ];
  host.innerHTML = options.map((o) => `
    <button class="scenario-option" type="button" data-scenario-choice="${escapeHtml(o.file)}" aria-pressed="false" title="${escapeHtml(o.name)}">
      ${o.file === RANDOM_SCENARIO
        ? '<span class="scenario-none" aria-hidden="true">🎲</span>'
        : o.file
          ? `<img src="${escapeHtml(scenarioThumbUrl(o.file))}" alt="" loading="lazy" decoding="async">`
          : '<span class="scenario-none" aria-hidden="true">✕</span>'}
      <span class="scenario-name">${escapeHtml(o.name)}</span>
    </button>`).join('');
}

// Aplica o cenário no fundo. Só o fundo recebe o blur (CSS); o velocímetro fica nítido.
// null (padrão) = primeiro cenário da lista; '' = sem cenário; nome desconhecido = primeiro cenário.
// Cenário "aleatório": troca a cada 5 km de trajeto; recomeça a contagem ao iniciar um trajeto.
const RANDOM_SCENARIO = 'random';
const RANDOM_STEP_M = 5000;
let randomScenarioFile = '';
let randomNextAtM = RANDOM_STEP_M;

function pickRandomScenario(avoid) {
  const pool = scenarioList.filter((f) => f !== avoid);
  const list = pool.length ? pool : scenarioList;
  return list[Math.floor(Math.random() * list.length)] || '';
}

// O cenário só fica carregado na tela cheia. Fora dela o fundo é solto e o navegador libera o GIF/WebP animado da memória.
let activeScenario = '';

function syncScenarioBg() {
  const bg = state.focusMode && activeScenario ? `url("${scenarioUrl(activeScenario)}")` : 'none';
  document.body.style.setProperty('--scenario', bg);
}

function applyScenario(file) {
  let ok;
  if (file === RANDOM_SCENARIO) {
    if (!scenarioList.includes(randomScenarioFile)) randomScenarioFile = pickRandomScenario('');
    ok = randomScenarioFile;
  } else if (file === '') ok = '';
  else if (file && scenarioList.includes(file)) ok = file;
  else ok = scenarioList[0] || '';
  const pressed = file === RANDOM_SCENARIO ? RANDOM_SCENARIO : ok;
  document.body.classList.toggle('has-scenario', !!ok);
  activeScenario = ok;
  syncScenarioBg();
  document.querySelectorAll('[data-scenario-choice]').forEach((b) => {
    b.setAttribute('aria-pressed', b.dataset.scenarioChoice === pressed ? 'true' : 'false');
  });
  // Centraliza o cenário escolhido no carrossel (só rola o carrossel, não a página).
  const track = document.getElementById('scenarioGallery');
  const sel = track?.querySelector('[aria-pressed="true"]');
  if (track && sel && track.clientWidth) {
    track.scrollTo({ left: sel.offsetLeft - (track.clientWidth - sel.offsetWidth) / 2, behavior: 'smooth' });
  }
}

function selectScenario(file) {
  state.settings.gaugeScenario = file;
  applyScenario(file);
  saveSettingsLocal(state.settings);
}

function rotateRandomScenario() {
  randomNextAtM += RANDOM_STEP_M;
  if (state.settings.gaugeScenario !== RANDOM_SCENARIO) return;
  randomScenarioFile = pickRandomScenario(randomScenarioFile);
  applyScenario(RANDOM_SCENARIO);
}

function stepScenario(dir) {
  const track = document.getElementById('scenarioGallery');
  if (track) track.scrollBy({ left: dir * track.clientWidth * 0.8, behavior: 'smooth' });
}

document.getElementById('scenarioGallery')?.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-scenario-choice]');
  if (btn) selectScenario(btn.dataset.scenarioChoice);
});

// Ícone de início na barra de funções: leva para a página inicial do site.
document.getElementById('homeBtn')?.addEventListener('click', () => {
  location.href = `${APP_BASE}/site/`;
});

document.querySelector('.scenario-carousel')?.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-scenario-step]');
  if (btn) stepScenario(Number(btn.dataset.scenarioStep));
});

// Abas da folha Aparência: Velocímetros | Cenários.
document.querySelector('.look-tabs')?.addEventListener('click', (e) => {
  const tab = e.target.closest('[data-look-tab]');
  if (!tab) return;
  const which = tab.dataset.lookTab;
  document.querySelectorAll('[data-look-tab]').forEach((b) => b.setAttribute('aria-selected', b.dataset.lookTab === which ? 'true' : 'false'));
  document.querySelectorAll('[data-look-panel]').forEach((p) => { p.hidden = p.dataset.lookPanel !== which; });
});

function selectGaugeStyle(styleId) {
  const id = GAUGE_STYLES[styleId] ? styleId : 'neon';
  state.settings.gaugeStyle = id;
  applyGaugeStyle(id);
  buildTicks();
  refreshSpeedDisplay();
  updatePeakMarker();
  saveSettingsLocal(state.settings);
}

function buildTicks() {
  const max = gaugeMax();
  const style = currentGaugeStyle();
  const frag = document.createDocumentFragment();
  el.gaugeTicks.replaceChildren();
  const drawTick = (v) => {
    const major = v % style.major === 0;
    const ang = toRad(135 + (270 * v) / max);
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    const rOuter = major ? 132 : 127;
    const rInner = 123;
    const line = document.createElementNS(SVG_NS, 'line');
    line.setAttribute('x1', (CX + cos * rOuter).toFixed(2));
    line.setAttribute('y1', (CY + sin * rOuter).toFixed(2));
    line.setAttribute('x2', (CX + cos * rInner).toFixed(2));
    line.setAttribute('y2', (CY + sin * rInner).toFixed(2));
    line.setAttribute('class', `tick-line${major ? ' major' : ''}`);
    frag.appendChild(line);
    if (v % style.label === 0 && v > 0 && v < max) {
      const text = document.createElementNS(SVG_NS, 'text');
      text.setAttribute('x', (CX + cos * 142).toFixed(2));
      text.setAttribute('y', (CY + sin * 142).toFixed(2));
      text.setAttribute('class', 'tick-label');
      text.textContent = String(v);
      frag.appendChild(text);
    }
  };
  for (let i = 0; i * style.step <= max + 1e-6; i += 1) {
    const v = Math.min(max, i * style.step);
    drawTick(v);
    if (v >= max) break;
  }
  el.gaugeTicks.appendChild(frag);
}

function updateSpeedAppearance(speed) {
  const limit = state.settings.overspeedLimit;
  const wasOver = state.overspeed;
  if (limit > 0 && speed >= limit) state.overspeed = true;
  else if (limit <= 0 || speed < limit - 5) state.overspeed = false;

  const red = state.overspeed || state.settings.alwaysRed;
  const style = currentGaugeStyle();
  let color = style.baseColor;
  let glow = style.baseGlow;
  if (red) {
    color = '#ff2f43';
    glow = 'rgba(255, 47, 67, 0.5)';
  } else {
    const b = state.settings.colorBands;
    if (speed >= b.magenta) { color = '#ff2bd6'; glow = 'rgba(255, 43, 214, 0.6)'; }
    else if (speed >= b.orange) { color = '#ff8a00'; glow = 'rgba(255, 138, 0, 0.55)'; }
    else if (speed >= b.green) { color = '#c6ff00'; glow = 'rgba(198, 255, 0, 0.5)'; }
  }
  // Trocar variável na raiz recalcula o estilo da página toda: só quando a cor muda de fato.
  if (root.style.getPropertyValue('--speed-color') !== color) {
    root.style.setProperty('--speed-color', color);
    root.style.setProperty('--speed-glow', glow);
  }
  el.speedStage.classList.toggle('overspeed', state.overspeed);
  return { wasOver, isOver: state.overspeed };
}

let renderedSpeedKey = '';

function renderSpeed(kmh) {
  const safe = clampNum(kmh);
  const key = `${safe.toFixed(1)}|${gaugeMax()}`;
  if (key === renderedSpeedKey) return;
  renderedSpeedKey = key;
  const text = String(Math.round(safe));
  el.speedValue.textContent = text;
  el.speedValue.dataset.digits = String(Math.min(text.length, 4));
  if (el.speedMs) el.speedMs.textContent = fmt1(safe / 3.6);
  if (!el.gaugeProgress) return;
  const max = gaugeMax();
  const frac = Math.min(safe, max) / max;
  el.gaugeProgress.style.strokeDashoffset = String(75 * (1 - frac));
  const ang = toRad(135 + 270 * frac);
  const tipX = CX + Math.cos(ang) * ARC_R;
  const tipY = CY + Math.sin(ang) * ARC_R;
  el.gaugeTip.setAttribute('cx', tipX.toFixed(2));
  el.gaugeTip.setAttribute('cy', tipY.toFixed(2));
  el.gaugeTip.style.opacity = safe > 0.6 ? '1' : '0';
  if (el.gaugeNeedle) {
    el.gaugeNeedle.setAttribute('transform', `rotate(${(270 * frac - 135).toFixed(2)} 160 160)`);
  }
}

function updatePeakMarker() {
  if (el.peakBadge) el.peakBadge.textContent = String(Math.round(state.maxSpeed || 0));
  if (!el.peakMarker) return;
  if (state.maxSpeed > 0) {
    const max = gaugeMax();
    const frac = Math.min(state.maxSpeed, max) / max;
    const ang = toRad(135 + 270 * frac);
    const x = CX + Math.cos(ang) * ARC_R;
    const y = CY + Math.sin(ang) * ARC_R;
    el.peakMarker.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
    el.peakMarker.classList.remove('is-hidden');
  } else {
    el.peakMarker.classList.add('is-hidden');
  }
}

function updateCompass() {
  if (!el.compass) return;
  const heading = state.speed.heading;
  if (heading == null || !Number.isFinite(heading)) {
    el.compass.classList.add('no-heading');
    if (el.headingText) el.headingText.textContent = '—°';
    return;
  }
  el.compass.classList.remove('no-heading');
  el.compassArrow.setAttribute('transform', `rotate(${heading.toFixed(1)} 40 40)`);
  if (el.headingText) el.headingText.textContent = `${Math.round(heading)}°`;
}

/* ---------- Recorde, altitude e histórico de velocidade ---------- */

function registerMax(kmh, fix) {
  const prev = state.maxSpeed;
  state.maxSpeed = kmh;
  state.maxPos = { lat: fix.lat, lon: fix.lon, acc: fix.acc, alt: fix.alt };
  state.maxTime = fix.t;
  updatePeakMarker();
  updateRecordUI();
  if (el.recordCard) {
    el.recordCard.classList.remove('flash');
    void el.recordCard.offsetWidth;
    el.recordCard.classList.add('flash');
  }
  if (kmh >= 5) vibrate(35);
  const now = Date.now();
  const worthy = kmh >= 5 && (prev === 0 ? kmh >= 10 : kmh - prev >= 1.5) && now - lastRecordToast > 2500;
  if (worthy) {
    lastRecordToast = now;
    showToast(`Novo recorde: ${fmt1(kmh)} km/h`);
  }
}

function updateRecordUI() {
  if (!el.recordSpeed || !el.recordInfo) return;
  const has = state.maxSpeed > 0 && state.maxPos;
  el.recordSpeed.textContent = has ? `${fmt1(state.maxSpeed)} km/h` : '— km/h';
  if (has) {
    const p = state.maxPos;
    const when = state.maxTime
      ? new Date(state.maxTime).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
      : '—';
    const alt = Number.isFinite(p.alt) ? ` · ${Math.round(p.alt)} m` : '';
    el.recordInfo.innerHTML = `Lat ${p.lat.toFixed(5)} · Lon ${p.lon.toFixed(5)}<br><small>±${Math.round(p.acc || 0)} m · ${when}${alt}</small>`;
    el.mapRecordLink.setAttribute('href', `https://www.google.com/maps?q=${p.lat.toFixed(6)},${p.lon.toFixed(6)}`);
  } else {
    el.recordInfo.textContent = 'Ainda sem recorde registrado.';
    el.mapRecordLink.removeAttribute('href');
  }
  el.copyRecordBtn.classList.toggle('is-disabled', !has);
  el.mapRecordLink.classList.toggle('is-disabled', !has);
}

function updateAltitude(fix) {
  if (fix.alt == null) return;
  const a = state.altitude;
  if (a.last != null) {
    const diff = fix.alt - a.last;
    if (diff > 0.6) { a.up += diff; a.last = fix.alt; }
    else if (diff < -0.6) { a.down += -diff; a.last = fix.alt; }
  } else {
    a.last = fix.alt;
  }
  if (a.min == null || fix.alt < a.min) a.min = fix.alt;
  if (a.max == null || fix.alt > a.max) a.max = fix.alt;
}

function pruneHistory(now) {
  while (state.history.length && now - state.history[0].t > HISTORY_MS + 2000) state.history.shift();
}

function setupCanvas(canvas) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return null;
  const targetW = Math.round(w * dpr);
  const targetH = Math.round(h * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

function drawSpark() {
  if (!el.spark || el.dataPanel.classList.contains('hidden')) return;
  const c = setupCanvas(el.spark);
  if (!c) return;
  const { ctx, w, h } = c;
  ctx.clearRect(0, 0, w, h);

  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(120,140,255,.1)';
  for (let i = 1; i < 4; i++) {
    const y = Math.round((h * i) / 4) + 0.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  const now = Date.now();
  const hist = state.history;
  pruneHistory(now);

  ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, monospace';

  if (hist.length < 2) {
    ctx.fillStyle = 'rgba(143,152,196,.65)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('AGUARDANDO DADOS DE VELOCIDADE…', w / 2, h / 2);
    return;
  }

  let maxV = 20;
  for (const p of hist) if (p.kmh > maxV) maxV = p.kmh;
  maxV = Math.max(20, Math.ceil((maxV * 1.15) / 10) * 10);

  const padL = 40;
  const padR = 12;
  const padT = 12;
  const padB = 14;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const xOf = (t) => padL + plotW * (1 - (now - t) / HISTORY_MS);
  const yOf = (v) => padT + plotH * (1 - Math.min(v, maxV) / maxV);

  const visible = hist.filter((p) => xOf(p.t) >= padL - 4);
  if (visible.length < 2) {
    ctx.fillStyle = 'rgba(143,152,196,.65)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('AGUARDANDO DADOS DE VELOCIDADE…', w / 2, h / 2);
    return;
  }

  const first = visible[0];
  const last = visible[visible.length - 1];
  const firstX = xOf(first.t);
  const lastX = xOf(last.t);
  const lastY = yOf(last.kmh);

  const trace = () => {
    ctx.beginPath();
    visible.forEach((p, i) => {
      const x = xOf(p.t);
      const y = yOf(p.kmh);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
  };

  ctx.save();
  const fillGrad = ctx.createLinearGradient(0, padT, 0, h - padB);
  fillGrad.addColorStop(0, 'rgba(0,245,255,.32)');
  fillGrad.addColorStop(1, 'rgba(0,245,255,0)');
  trace();
  ctx.lineTo(lastX, h - padB);
  ctx.lineTo(firstX, h - padB);
  ctx.closePath();
  ctx.fillStyle = fillGrad;
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = '#00f5ff';
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(0,245,255,.8)';
  ctx.shadowBlur = 10;
  trace();
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.fillStyle = '#eaffff';
  ctx.shadowColor = '#00f5ff';
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.arc(lastX, lastY, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = 'rgba(143,152,196,.8)';
  ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(maxV), padL - 7, padT + 2);
  ctx.fillText('0', padL - 7, h - padB);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = 'rgba(143,152,196,.55)';
  ctx.fillText('km/h', 10, 9);
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.fillText('agora', w - 8, h - 4);
}

function drawRoute() {
  if (!el.route || el.dataPanel.classList.contains('hidden')) return;
  const c = setupCanvas(el.route);
  if (!c) return;
  const { ctx, w, h } = c;
  ctx.clearRect(0, 0, w, h);

  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(120,140,255,.07)';
  const grid = 32;
  for (let x = grid; x < w; x += grid) {
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, h);
    ctx.stroke();
  }
  for (let y = grid; y < h; y += grid) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(w, y + 0.5);
    ctx.stroke();
  }

  ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = 'rgba(143,152,196,.7)';
  ctx.fillText('N ↑', 10, 9);

  const pts = state.activePoints;
  if (!pts.length) {
    ctx.fillStyle = 'rgba(143,152,196,.65)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText('SEM TRAJETO AINDA', w / 2, h / 2 - 6);
    ctx.font = '500 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = 'rgba(143,152,196,.5)';
    ctx.fillText('o desenho aparece ao iniciar a viagem', w / 2, h / 2 + 12);
    return;
  }

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const p of pts) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lon < minLon) minLon = p.lon;
    if (p.lon > maxLon) maxLon = p.lon;
  }

  const midLat = (minLat + maxLat) / 2;
  const kx = Math.cos(toRad(midLat)) || 1;
  const spanX = (maxLon - minLon) * kx;
  const spanY = maxLat - minLat;
  const pad = 24;
  const plot = Math.max(40, Math.min(w - pad * 2, h - pad * 2));
  const span = Math.max(spanX, spanY, 0.00045) * 1.12;
  const scale = plot / span;
  const cx = ((minLon + maxLon) / 2) * kx;
  const cy = (minLat + maxLat) / 2;
  const toX = (lon) => w / 2 + (lon * kx - cx) * scale;
  const toY = (lat) => h / 2 - (lat - cy) * scale;

  const trace = () => {
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const x = toX(pts[i].lon);
      const y = toY(pts[i].lat);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  };

  const lineGrad = ctx.createLinearGradient(0, 0, w, 0);
  lineGrad.addColorStop(0, '#00f5ff');
  lineGrad.addColorStop(0.55, '#7b5cff');
  lineGrad.addColorStop(1, '#ff2bd6');
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  ctx.save();
  ctx.shadowColor = 'rgba(0,245,255,.7)';
  ctx.shadowBlur = 14;
  ctx.strokeStyle = lineGrad;
  ctx.lineWidth = 3.2;
  trace();
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = 'rgba(255,255,255,.5)';
  ctx.lineWidth = 1;
  trace();
  ctx.stroke();

  for (const p of pts) {
    if (!p.mark) continue;
    const x = toX(p.lon);
    const y = toY(p.lat);
    ctx.save();
    ctx.fillStyle = '#ff8a00';
    ctx.shadowColor = '#ff8a00';
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const sx = toX(pts[0].lon);
  const sy = toY(pts[0].lat);
  ctx.save();
  ctx.fillStyle = '#c6ff00';
  ctx.shadowColor = '#c6ff00';
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.arc(sx, sy, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const mp = state.maxPos;
  if (mp && Number.isFinite(mp.lat) && Number.isFinite(mp.lon)) {
    const mx = toX(mp.lon);
    const my = toY(mp.lat);
    ctx.save();
    ctx.strokeStyle = '#ff2bd6';
    ctx.fillStyle = '#ff2bd6';
    ctx.shadowColor = '#ff2bd6';
    ctx.shadowBlur = 12;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(mx, my, 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(mx, my, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = '#ff7be4';
    ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const lx = Math.min(Math.max(mx + 11, 4), w - 38);
    const ly = Math.min(Math.max(my - 8, 10), h - 10);
    ctx.fillText('MÁX', lx, ly);
  }

  const last = pts[pts.length - 1];
  const nx = toX(last.lon);
  const ny = toY(last.lat);
  ctx.save();
  ctx.strokeStyle = 'rgba(0,245,255,.45)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(nx, ny, 8, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#00f5ff';
  ctx.shadowColor = '#00f5ff';
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.arc(nx, ny, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/* ---------- Painel de dados ---------- */

function updateDataPanel() {
  if (!el.dataPanel || el.dataPanel.classList.contains('hidden')) return;
  const trip = state.activeTrip;
  const elapsed = trip ? tripElapsed(trip) : 0;
  const dist = trip ? (trip.distanceM || 0) : 0;
  const moving = trip ? (trip.movingMs || 0) : 0;
  el.statTimeVal.textContent = fmtDuration(elapsed);
  if (dist >= 1000) {
    el.statDistVal.textContent = fmt2(dist / 1000);
    el.statDistUnit.textContent = 'km';
  } else {
    el.statDistVal.textContent = String(Math.round(dist));
    el.statDistUnit.textContent = 'm';
  }
  const avg = elapsed > 1000 ? (dist / (elapsed / 1000)) * 3.6 : 0;
  const avgMove = moving > 1000 ? (dist / (moving / 1000)) * 3.6 : 0;
  el.statAvgVal.textContent = fmt1(avg);
  el.statAvgMoveVal.textContent = fmt1(avgMove);
  const maxV = trip ? Math.max(trip.maxSpeedKmh || 0, state.maxSpeed || 0) : (state.maxSpeed || 0);
  el.statMaxVal.textContent = fmt1(maxV);
  el.statMovingVal.textContent = fmtDuration(moving);
  el.statAltVal.textContent = state.speed.currentAlt == null ? '—' : String(Math.round(state.speed.currentAlt));
  el.statAccVal.textContent = state.speed.currentAcc == null ? '—' : String(Math.round(state.speed.currentAcc));
  const a = state.altitude;
  el.elevUp.textContent = `+${Math.round(a.up)} m`;
  el.elevDown.textContent = `−${Math.round(a.down)} m`;
  el.elevMax.textContent = a.max == null ? '—' : `${Math.round(a.max)} m`;
  el.elevMin.textContent = a.min == null ? '—' : `${Math.round(a.min)} m`;
  el.routePoints.textContent = `${state.activePoints.length} pts`;
}

function applyDataPanelOpen(open, persist = true) {
  const on = !!open;
  if (on) {
    closeSheets();
    closeConfigPanel();
    if (!el.historyPanel.classList.contains('hidden')) hideHistoryPanel();
  }
  el.dataPanel.classList.toggle('hidden', !on);
  el.dataPanelBtn.setAttribute('aria-pressed', String(on));
  document.body.classList.toggle('data-modal-open', on);
  if (on) {
    updateDataPanel();
    drawSpark();
    drawRoute();
    updateRecordUI();
  }
  if (persist) {
    state.settings.dataPanelOpen = on;
    persistSettingsSoon();
  }
}

/* ---------- Quilômetros percorridos no dia (rodapé) ---------- */

function startOfLocalDay(ms = Date.now()) {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function dayKey(ms = Date.now()) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

async function computeKmTodayBase() {
  const dayStart = startOfLocalDay();
  state.kmTodayDay = dayKey();
  try {
    const trips = await getAllTrips();
    let m = 0;
    for (const t of trips) {
      if ((t.startedAt || 0) >= dayStart && t.id !== state.activeTrip?.id) m += t.distanceM || 0;
    }
    state.kmTodayBase = m;
  } catch {
    state.kmTodayBase = 0;
  }
  renderKmToday();
}

// Distância andada sem trajeto em andamento, em metros por dia: { [dayKey()]: m }.
const FREE_KM_KEY = 'veloff.free.distance';
let freeByDay = {};
let freeSavedAt = 0;
try { freeByDay = JSON.parse(localStorage.getItem(FREE_KM_KEY)) || {}; } catch { /* modo privado */ }

function freeTodayM() {
  return freeByDay[dayKey()] || 0;
}

function addFreeDistance(meters) {
  freeByDay[dayKey()] = freeTodayM() + meters;
  if (Date.now() - freeSavedAt >= 5000) saveFreeDistance();
}

function saveFreeDistance() {
  freeSavedAt = Date.now();
  try { localStorage.setItem(FREE_KM_KEY, JSON.stringify(freeByDay)); } catch { /* modo privado */ }
}

function kmToday() {
  const trip = state.activeTrip;
  const active = trip && (trip.startedAt || 0) >= startOfLocalDay() ? (trip.distanceM || 0) : 0;
  return (state.kmTodayBase || 0) + active + freeTodayM();
}

// Aparece com trajeto em andamento (inclusive no semáforo) ou andando sem trajeto; parado sem trajeto, some.
function renderKmToday() {
  const show = state.activeTrip?.status === 'active' || Date.now() - state.lastMovingAt < STOP_TOLERANCE_MS;
  el.kmPill.classList.toggle('hidden', !show);
  if (!show) return;
  // Verde: faltam 10% ou menos até o destino.
  const frac = state.activeTrip?.progressFrac;
  el.kmPill.classList.toggle('is-arriving', Number.isFinite(frac) && frac >= 0.9);
  const text = fmt1(kmToday() / 1000);
  if (el.kmValue.textContent !== text) el.kmValue.textContent = text;
}

/* ---------- Câmera e transmissão ---------- */

function stopCamera() {
  // Transmitindo, a câmera é da transmissão: só o PARAR TRANSMISSÃO ou o fim do trajeto encerram.
  if (isTransmitting()) return;
  if (state.camStream) {
    for (const track of state.camStream.getTracks()) track.stop();
  }
  state.camStream = null;
  if (el.camVideo) el.camVideo.srcObject = null;
  if (el.camToggleBtn) el.camToggleBtn.textContent = 'LIGAR CÂMERA';
  if (el.camStatus) el.camStatus.textContent = 'Câmera desligada';
}

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    el.camStatus.textContent = 'Câmera indisponível neste navegador.';
    showToast('Este navegador não oferece acesso à câmera');
    return false;
  }
  if (!window.isSecureContext) {
    el.camStatus.textContent = 'A câmera exige HTTPS (ou localhost).';
    showToast('Abra o VELOFF em HTTPS para usar a câmera', 3600);
    return false;
  }
  stopCamera();
  try {
    state.camStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: state.camFacing, width: { ideal: 1280 }, height: { ideal: 1280 } },
      audio: false,
    });
    el.camVideo.srcObject = state.camStream;
    el.camVideo.play().catch(() => {});
    el.camStatus.textContent = `Câmera ligada (${state.camFacing === 'user' ? 'frente' : 'traseira'})`;
    el.camToggleBtn.textContent = 'DESLIGAR CÂMERA';
    return true;
  } catch (err) {
    state.camStream = null;
    el.camStatus.textContent = err?.name === 'NotAllowedError'
      ? 'Permissão de câmera negada.'
      : err?.name === 'NotFoundError'
        ? 'Nenhuma câmera encontrada.'
        : `Não consegui abrir a câmera${err?.message ? `: ${err.message}` : ''}.`;
    el.camToggleBtn.textContent = 'LIGAR CÂMERA';
    return false;
  }
}

function openCamWindow() {
  el.camWindow.classList.remove('hidden');
  el.camBtn.setAttribute('aria-expanded', 'true');
  // Transmitindo: a câmera já está ligada; não reinicia (isso derrubaria a transmissão).
  if (state.whip.phase === 'idle' || state.whip.phase === 'error') startCamera();
}

function closeCamWindow() {
  el.camWindow.classList.add('hidden');
  el.camBtn.setAttribute('aria-expanded', 'false');
  // Transmitindo: a janela some, mas a câmera e a transmissão continuam (botão ● AO VIVO no topo).
  if (state.whip.phase !== 'idle' && state.whip.phase !== 'error') return;
  stopCamera();
  el.camServices.classList.add('hidden');
}

/* ---------- Transmissão direta via WHIP (OpenVibe.Live) ---------- */

const WHIP_URL_KEY = 'veloff.whip.url';
const EMERGENCY_PIN_KEY = 'veloff.emergency.pin';

function setWhipStatus(text) {
  if (el.whipStatus) el.whipStatus.textContent = text;
}

// Ícone da câmera só aparece com trajeto em andamento (ou transmitindo).
function updateCamAvailability() {
  const live = state.whip.phase !== 'idle' && state.whip.phase !== 'error';
  const available = !!state.activeTrip || live;
  el.camBtn?.classList.toggle('hidden', !available);
  if (!available && el.camWindow && !el.camWindow.classList.contains('hidden')) closeCamWindow();
  // Dados de telemetria só existem com um trajeto em andamento (o histórico mostra os trajetos já feitos).
  const hasTrip = !!state.activeTrip;
  el.dataPanelBtn?.classList.toggle('hidden', !hasTrip);
  if (!hasTrip && el.dataPanel && !el.dataPanel.classList.contains('hidden')) applyDataPanelOpen(false, false);
}

function updateWhipUI() {
  updateCamAvailability();
  if (!el.whipToggleBtn) return;
  const active = state.whip.phase !== 'idle' && state.whip.phase !== 'error';
  el.whipToggleBtn.textContent = active ? 'PARAR TRANSMISSÃO' : 'INICIAR TRANSMISSÃO';
  el.whipToggleBtn.classList.toggle('is-live', active);
  el.liveBadge?.classList.toggle('hidden', !active);
  el.liveBanner?.classList.toggle('hidden', !active);
  if (el.whipUrlInput) el.whipUrlInput.disabled = active;
  if (el.whipSourceSelect) el.whipSourceSelect.disabled = active;
}

function preferWhipCodecs(transceiver, kind) {
  try {
    if (!transceiver.setCodecPreferences || !RTCRtpSender.getCapabilities) return;
    const caps = RTCRtpSender.getCapabilities(kind);
    if (!caps?.codecs) return;
    const wanted = kind === 'video' ? ['video/vp8', 'video/h264'] : ['audio/opus'];
    const rank = (c) => {
      const i = wanted.indexOf(String(c.mimeType || '').toLowerCase());
      return i === -1 ? wanted.length : i;
    };
    transceiver.setCodecPreferences([...caps.codecs].sort((a, b) => rank(a) - rank(b)));
  } catch { /* opcional */ }
}

// Microfone da transmissão. Enquanto o app fala ou toca um som, o microfone fica mudo:
// senão o alto-falante do celular volta para a transmissão como eco.
let whipMic = null;
let micMuteUntil = 0;
let micUnmuteTimer = null;
function muteMicFor(ms) {
  if (!whipMic) return;
  whipMic.enabled = false;
  micMuteUntil = Math.max(micMuteUntil, Date.now() + ms);
  clearTimeout(micUnmuteTimer);
  micUnmuteTimer = setTimeout(() => {
    if (whipMic && Date.now() >= micMuteUntil) whipMic.enabled = true;
  }, Math.max(0, micMuteUntil - Date.now()) + 50);
}

async function attachWhipMicrophone(stream) {
  if (!navigator.mediaDevices?.getUserMedia) return null;
  try {
    const audioStream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false,
    });
    const track = audioStream.getAudioTracks()[0];
    if (!track) return null;
    stream.addTrack(track);
    whipMic = track;
    return track;
  } catch {
    return null;
  }
}

function createWhipHudComposer(videoEl) {
  const canvas = el.whipPreviewCanvas || document.createElement('canvas');
  const W = 1280;
  const H = 720;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  let stopped = false;
  let raf = 0;

  const draw = () => {
    if (stopped || !ctx) return;
    ctx.fillStyle = '#040614';
    ctx.fillRect(0, 0, W, H);
    const vw = videoEl?.videoWidth || 0;
    const vh = videoEl?.videoHeight || 0;
    if (videoEl && vw > 0 && vh > 0) {
      const scale = Math.max(W / vw, H / vh);
      const dw = vw * scale;
      const dh = vh * scale;
      ctx.drawImage(videoEl, (W - dw) / 2, (H - dh) / 2, dw, dh);
    }

    const grad = ctx.createLinearGradient(0, H * 0.42, 0, H);
    grad.addColorStop(0, 'rgba(2, 4, 14, 0)');
    grad.addColorStop(1, 'rgba(2, 4, 14, 0.82)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, H * 0.42, W, H * 0.58);

    const speed = Math.round(clampNum(state.speed.smoothed));
    const max = Math.round(state.maxSpeed || 0);
    const color = root.style.getPropertyValue('--speed-color').trim() || '#f4f7ff';

    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = '900 30px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillStyle = '#00f5ff';
    ctx.fillText('VELOFF', 36, 30);

    ctx.textAlign = 'right';
    ctx.font = '800 24px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.fillStyle = '#ff2bd6';
    ctx.fillText(`MÁX ${max} km/h`, W - 36, 34);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = color;
    ctx.shadowBlur = 28;
    ctx.fillStyle = color;
    ctx.font = '900 210px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.fillText(String(speed), W / 2, H * 0.6);
    ctx.shadowBlur = 0;
    ctx.font = '800 36px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillStyle = '#cfd6ff';
    ctx.fillText('km/h', W / 2, H * 0.84);
    ctx.restore();

    raf = requestAnimationFrame(draw);
  };
  draw();

  const stream = canvas.captureStream(30);
  return {
    stream,
    canvas,
    stop() {
      stopped = true;
      cancelAnimationFrame(raf);
      for (const track of stream.getTracks()) {
        try { track.stop(); } catch { /* ignore */ }
      }
    },
  };
}

async function startWhipBroadcast() {
  if (state.whip.phase !== 'idle' && state.whip.phase !== 'error') return;
  const url = String(el.whipUrlInput?.value || '').trim();
  if (!/^https?:\/\/[^/]+\/whip\/[^/?#]+\/?$/.test(url)) {
    setWhipStatus('Cole o endereço WHIP completo, ex.: https://whip.openvibe.live/whip/…');
    showToast('Endereço WHIP inválido');
    return;
  }
  if (!window.RTCPeerConnection) {
    setWhipStatus('Este navegador não suporta transmissão WebRTC.');
    return;
  }
  if (!window.isSecureContext) {
    setWhipStatus('A transmissão exige HTTPS (ou localhost).');
    return;
  }

  const source = el.whipSourceSelect?.value || 'camera';
  const whip = state.whip;
  whip.phase = 'starting';
  whip.source = source;
  updateWhipUI();
  setWhipStatus(source === 'screen' ? 'Escolha a aba ou janela para transmitir…' : 'Preparando câmera e microfone…');

  let stream = null;
  let ownedStream = false;
  let extraAudio = null;
  let trackEndHandler = null;
  let composer = null;
  let pc = null;
  try {
    if (source === 'screen') {
      if (!navigator.mediaDevices?.getDisplayMedia) {
        throw new Error('Este aparelho/navegador não permite compartilhar a tela.');
      }
      try {
        stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: true });
      } catch (err) {
        if (err?.name === 'NotAllowedError' || err?.name === 'AbortError') throw err;
        stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: false });
      }
      ownedStream = true;
    } else {
      if (!state.camStream) {
        const ok = await startCamera();
        if (!ok || !state.camStream) throw new Error('Não foi possível abrir a câmera.');
      }
      if (source === 'hud') {
        composer = createWhipHudComposer(el.camVideo);
        stream = new MediaStream();
        for (const track of composer.stream.getVideoTracks()) stream.addTrack(track);
        el.camVideo?.classList.add('hidden');
        el.whipPreviewCanvas?.classList.remove('hidden');
        ownedStream = true;
      } else {
        stream = state.camStream;
      }
      extraAudio = await attachWhipMicrophone(stream);
    }

    whip.mediaStream = ownedStream ? stream : null;
    whip.broadcastStream = stream;
    whip.composer = composer;
    whip.extraAudio = extraAudio;
    setWhipStatus('Conectando ao OpenVibe.Live…');

    pc = new RTCPeerConnection({ iceServers: [] });
    whip.pc = pc;
    for (const track of stream.getTracks()) {
      const init = { direction: 'sendonly', streams: [stream] };
      if (track.kind === 'video') init.sendEncodings = [{ maxBitrate: 3000000 }];
      const transceiver = pc.addTransceiver(track, init);
      preferWhipCodecs(transceiver, track.kind);
    }

    pc.addEventListener('connectionstatechange', () => {
      if (state.whip.pc !== pc) return;
      const cs = pc.connectionState;
      if (cs === 'connected') {
        state.whip.phase = 'live';
        startVideoHeartbeat();
        startCamFlipTimer();
        const label = source === 'screen' ? 'tela' : source === 'hud' ? 'câmera + velocímetro' : 'câmera + microfone';
        setWhipStatus(`AO VIVO no OpenVibe · ${label}`);
        updateWhipUI();
      } else if (cs === 'failed') {
        stopWhipBroadcast('conexão falhou');
        setWhipStatus('A transmissão não conectou. Confira a internet e tente de novo.');
        showToast('Transmissão interrompida');
      } else if (cs === 'disconnected' && state.whip.phase === 'live') {
        state.whip.phase = 'connecting';
        setWhipStatus('Conexão instável — reconectando…');
        updateWhipUI();
      }
    });

    if (source === 'screen') {
      for (const track of stream.getTracks()) {
        track.addEventListener('ended', () => {
          if (state.whip.pc === pc) stopWhipBroadcast('compartilhamento encerrado');
        }, { once: true });
      }
    } else {
      trackEndHandler = () => {
        // A câmera parou (ex.: o aparelho trocou de app): tenta reabrir a mesma câmera; a transmissão segue.
        if (state.whip.pc === pc) swapBroadcastTrack(state.camFacing);
      };
      whip.trackEndHandler = trackEndHandler;
      stream.getVideoTracks()[0]?.addEventListener('ended', trackEndHandler, { once: true });
    }

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/sdp' },
      body: pc.localDescription.sdp,
    });
    if (resp.status !== 201) {
      const code = resp.headers.get('X-WHIP-ERROR');
      let detail = '';
      let raw = '';
      try {
        raw = await resp.text();
        detail = JSON.parse(raw)?.error || '';
      } catch { /* resposta sem JSON */ }
      showOpenvibeReply({ etapa: 'envio', status: resp.status, erro_whip: code, detalhe: detail || raw.slice(0, 300) });
      throw new Error(`WHIP HTTP ${resp.status}${code ? ` (${code})` : ''}${detail ? `: ${detail}` : ''}`);
    }
    const location = resp.headers.get('Location');
    whip.resourceUrl = location ? new URL(location, url).href : null;
    showOpenvibeReply({ etapa: 'envio', status: resp.status, resposta: 'aceita (SDP recebido)', sessao: location ? 'criada' : 'sem Location' });
    await pc.setRemoteDescription({ type: 'answer', sdp: await resp.text() });
    try { localStorage.setItem(WHIP_URL_KEY, url); } catch { /* modo privado */ }
    whip.phase = 'connecting';
    updateWhipUI();
  } catch (err) {
    await stopWhipBroadcast('erro', true);
    const name = err?.name;
    const message = name === 'NotAllowedError'
      ? 'Permissão negada para câmera, microfone ou tela.'
      : name === 'AbortError'
        ? 'Compartilhamento de tela cancelado.'
        : err?.message || 'Não consegui começar a transmissão.';
    state.whip.phase = 'error';
    setWhipStatus(message);
    if (name !== 'NotAllowedError' && name !== 'AbortError') showOpenvibeReply({ etapa: 'envio', erro: message });
    updateWhipUI();
    showToast('Não deu para transmitir agora');
  }
}

// Enquanto o vídeo está no ar, avisa o servidor a cada 10 s (o painel admin mostra o aparelho como ao vivo).
let videoHeartbeatTimer = null;
function beatVideoStatus(live) {
  if (!navigator.onLine) return;
  postVideoStatus(live).catch(() => { /* melhor esforço */ });
}
function startVideoHeartbeat() {
  stopVideoHeartbeat(false);
  beatVideoStatus(true);
  videoHeartbeatTimer = setInterval(() => beatVideoStatus(true), 10000);
  keepScreenAwakeWhileLive();
}
function stopVideoHeartbeat(notify = true) {
  if (videoHeartbeatTimer) clearInterval(videoHeartbeatTimer);
  videoHeartbeatTimer = null;
  if (notify) {
    beatVideoStatus(false);
    releaseLiveWakeLock();
  }
}

// Tela não apaga enquanto transmite com o app aberto (o sistema libera ao sair do app).
let liveWakeLock = null;
async function keepScreenAwakeWhileLive() {
  if (liveWakeLock || !('wakeLock' in navigator)) return;
  try {
    liveWakeLock = await navigator.wakeLock.request('screen');
    liveWakeLock.addEventListener('release', () => { liveWakeLock = null; });
  } catch {
    liveWakeLock = null;
  }
}
function releaseLiveWakeLock() {
  try { liveWakeLock?.release(); } catch { /* ignore */ }
  liveWakeLock = null;
}

// Duplo toque na logo: transmissão de emergência, sem abrir a câmera.
function getEmergencyPin() {
  try { return localStorage.getItem(EMERGENCY_PIN_KEY) || ''; } catch { return ''; }
}
async function startEmergencyLive() {
  audio.unlock();
  if (state.whip.phase !== 'idle' && state.whip.phase !== 'error') {
    showToast('Já está transmitindo');
    return;
  }
  const pin = getEmergencyPin();
  if (pin && window.prompt('PIN da emergência') !== pin) {
    showToast('PIN incorreto');
    return;
  }
  if (!(await loadWhipFromServerQuiet())) {
    showToast('Canal indisponível. Confira placa e chave nas configurações.');
    return;
  }
  if (el.whipSourceSelect?.value === 'screen') el.whipSourceSelect.value = 'camera';
  startWhipBroadcast();
}

/* ---------- Troca frontal/traseira durante a transmissão ---------- */

// Transmitindo pela câmera (ou câmera + velocímetro): troca a cada 5 min sem derrubar a conexão.
const CAM_FLIP_MS = 5 * 60 * 1000;
let camFlipTimer = null;

function startCamFlipTimer() {
  stopCamFlipTimer();
  camFlipTimer = setInterval(() => { if (!photoBusy) flipBroadcastCamera(); }, CAM_FLIP_MS);
}

function stopCamFlipTimer() {
  if (camFlipTimer) clearInterval(camFlipTimer);
  camFlipTimer = null;
}

async function flipBroadcastCamera() {
  return swapBroadcastTrack(state.camFacing === 'environment' ? 'user' : 'environment');
}

// Troca a faixa de vídeo da câmera na transmissão (mesma conexão). Usada pelo timer, pelo botão e ao cair a câmera.
async function swapBroadcastTrack(next, { quiet = false } = {}) {
  const whip = state.whip;
  if (whip.phase !== 'live' || !whip.pc || !state.camStream || whip.paused) return;
  if (whip.source !== 'camera' && whip.source !== 'hud') return;
  let fresh = null;
  try {
    fresh = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: next, width: { ideal: 1280 }, height: { ideal: 1280 } },
      audio: false,
    });
  } catch {
    showToast('Não consegui trocar a câmera agora');
    return;
  }
  const newTrack = fresh.getVideoTracks()[0];
  // Se a transmissão terminou enquanto a câmera abria, descarta a nova.
  if (whip.phase !== 'live' || !whip.pc || !state.camStream || !newTrack) {
    fresh.getTracks().forEach((t) => t.stop());
    return;
  }

  const cam = state.camStream;
  const oldTrack = cam.getVideoTracks()[0];
  cam.removeTrack(oldTrack);
  cam.addTrack(newTrack);
  oldTrack?.stop();
  state.camFacing = next;
  if (el.camVideo) el.camVideo.srcObject = cam;
  el.camVideo?.play().catch(() => {});

  if (whip.source === 'camera') {
    // A transmissão envia a própria faixa da câmera: troca a faixa no envio, sem reconectar.
    const sender = whip.pc.getSenders().find((s) => s.track && s.track.kind === 'video');
    try { await sender?.replaceTrack(newTrack); } catch { /* conexão em troca de estado */ }
    if (whip.paused) newTrack.enabled = false;
    if (whip.trackEndHandler) newTrack.addEventListener('ended', whip.trackEndHandler, { once: true });
  }
  if (el.camStatus) el.camStatus.textContent = `Câmera ligada (${next === 'user' ? 'frente' : 'traseira'})`;
  if (!quiet) showToast(`Câmera trocada: ${next === 'user' ? 'frontal' : 'traseira'}`, 2200);
}

async function stopWhipBroadcast(reason = '', keepStatus = false) {
  const whip = state.whip;
  stopCamFlipTimer();
  stopVideoHeartbeat(true);
  const pc = whip.pc;
  const resourceUrl = whip.resourceUrl;
  const ownedStream = whip.mediaStream;
  const broadcastStream = whip.broadcastStream;
  const extraAudio = whip.extraAudio;
  const trackEndHandler = whip.trackEndHandler;
  const composer = whip.composer;
  const wasActive = Boolean(pc || resourceUrl || whip.phase === 'live' || whip.phase === 'connecting' || whip.phase === 'starting');

  whip.pc = null;
  whip.resourceUrl = null;
  whip.mediaStream = null;
  whip.broadcastStream = null;
  whip.extraAudio = null;
  whip.trackEndHandler = null;
  whip.composer = null;
  whip.source = null;
  whip.paused = false;
  whip.phase = 'idle';

  if (resourceUrl) {
    try { await fetch(resourceUrl, { method: 'DELETE', keepalive: true }); } catch { /* sessão já encerrada */ }
  }
  if (pc) { try { pc.close(); } catch { /* ignore */ } }
  if (composer) {
    try { composer.stop(); } catch { /* ignore */ }
  }
  if (el.whipPreviewCanvas) el.whipPreviewCanvas.classList.add('hidden');
  if (el.camVideo) el.camVideo.classList.remove('hidden');
  if (extraAudio) {
    try { broadcastStream?.removeTrack(extraAudio); } catch { /* ignore */ }
    try { extraAudio.stop(); } catch { /* ignore */ }
  }
  if (ownedStream) {
    for (const track of ownedStream.getTracks()) {
      if (track === extraAudio) continue;
      try { track.stop(); } catch { /* ignore */ }
    }
  }
  if (trackEndHandler && state.camStream) {
    for (const track of state.camStream.getTracks()) track.removeEventListener('ended', trackEndHandler);
  }
  if (!keepStatus && wasActive) {
    setWhipStatus(reason ? `Transmissão encerrada (${reason}).` : 'Transmissão encerrada.');
  }
  updateWhipUI();
}

/* ---------- Sheets ---------- */

function syncAppearanceButton() {
  if (!el.appearanceBtn) return;
  const open = activeSheetId === 'appearanceSheet';
  el.appearanceBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  el.appearanceBtn.classList.toggle('is-open', open);
}

function openSheet(id) {
  closeSheets();
  if (!el.dataPanel.classList.contains('hidden')) applyDataPanelOpen(false, false);
  activeSheetId = id;
  el.overlay.classList.remove('hidden');
  const sheet = $id(id);
  if (sheet) sheet.classList.remove('hidden');
  syncAppearanceButton();
}

function closeSheets(opts = {}) {
  // Menu: fecha com efeito (X, toque fora). Ao escolher uma opção, fecha na hora para não atrapalhar a próxima folha.
  const menu = document.getElementById('menuSheet');
  if (menu && !menu.classList.contains('hidden') && !menu.classList.contains('closing') && !opts.skipAnim) {
    menu.classList.add('closing');
    setTimeout(() => { menu.classList.remove('closing'); closeSheets({ skipAnim: true }); }, 220);
    return;
  }
  stopVoiceTraining();
  stopDestVoice();
  closeDestVoiceModal({ restoreFocus: false });
  activeSheetId = null;
  el.overlay.classList.add('hidden');
  for (const sheet of document.querySelectorAll('.sheet')) sheet.classList.add('hidden');
  syncAppearanceButton();
}

/* ---------- Atenção, motorista! ---------- */

function clearChecklistTimers() {
  for (const timer of checklistTimers) clearTimeout(timer);
  checklistTimers = [];
}

function closeChecklistModal() {
  checklistRun += 1;
  clearChecklistTimers();
  if (!el.checklistModal.classList.contains('hidden')) audio.stopSpeech();
  el.checklistModal.classList.add('hidden');
  document.body.classList.remove('checklist-open');
  el.checklistSteps.replaceChildren();
  el.checklistProgressBar.style.width = '0%';
  el.checklistDoneBtn.classList.add('hidden');
  el.checklistCard.classList.remove('is-complete');
  el.checklistStatus.textContent = '';
}

function runChecklistModal(items) {
  closeChecklistModal();
  const labels = (items || []).map((label) => String(label || '').trim()).filter(Boolean);
  if (!labels.length) return false;

  const run = ++checklistRun;
  const total = labels.length;
  const rows = labels.map((label, i) => {
    const row = document.createElement('div');
    row.className = 'checklist-step pending';
    const num = document.createElement('span');
    num.className = 'checklist-step-num';
    num.textContent = String(i + 1);
    const text = document.createElement('span');
    text.className = 'checklist-step-label';
    text.textContent = label;
    const mark = document.createElement('span');
    mark.className = 'checklist-step-mark';
    mark.setAttribute('aria-hidden', 'true');
    mark.textContent = '✓';
    row.append(num, text, mark);
    el.checklistSteps.appendChild(row);
    return row;
  });

  const setRowState = (activeIndex, doneCount) => {
    if (run !== checklistRun) return;
    rows.forEach((row, i) => {
      const active = i === activeIndex;
      const done = i < doneCount;
      row.classList.toggle('active', active);
      row.classList.toggle('done', done);
      row.classList.toggle('pending', !active && !done);
      if (active) row.setAttribute('aria-current', 'step');
      else row.removeAttribute('aria-current');
    });
    el.checklistProgressBar.style.width = `${Math.round((doneCount / total) * 100)}%`;
  };

  const complete = () => {
    if (run !== checklistRun) return;
    setRowState(-1, total);
    el.checklistProgressBar.style.width = '100%';
    el.checklistStatus.textContent = 'Tudo certo. Boa viagem!';
    el.checklistCard.classList.add('is-complete');
    el.checklistDoneBtn.classList.remove('hidden');
  };

  el.checklistStatus.textContent = 'Atenção, motorista!';
  el.checklistModal.classList.remove('hidden');
  document.body.classList.add('checklist-open');
  vibrate(20);

  const volume = state.settings.volume;
  if (state.settings.sound && volume > 0) audio.chime('reminder', volume);
  const canSpeak = state.settings.voice && volume > 0 && typeof window !== 'undefined' && 'speechSynthesis' in window;

  if (canSpeak) {
    const base = { volume, rate: 1.04 };
    audio.speak('Atenção, motorista! Vamos conferir a segurança antes de partir.', {
      ...base, interrupt: true,
      onstart: () => { if (run === checklistRun) setRowState(-1, 0); },
    });
    labels.forEach((label, i) => {
      audio.speak(label, {
        ...base,
        onstart: () => {
          if (run !== checklistRun) return;
          setRowState(i, i);
          el.checklistStatus.textContent = `Item ${i + 1} de ${total}`;
        },
        onend: () => { if (run === checklistRun) setRowState(-1, i + 1); },
      });
    });
    audio.speak('Tudo certo! Boa viagem e dirija com segurança.', {
      ...base,
      onstart: () => {
        if (run !== checklistRun) return;
        setRowState(-1, total);
        el.checklistStatus.textContent = 'Boa viagem!';
      },
      onend: () => { if (run === checklistRun) complete(); },
    });
  } else {
    const stepMs = 1500;
    labels.forEach((_, i) => {
      const at = 350 + i * stepMs;
      checklistTimers.push(setTimeout(() => {
        if (run !== checklistRun) return;
        setRowState(i, i);
        el.checklistStatus.textContent = `Item ${i + 1} de ${total}`;
      }, at));
      checklistTimers.push(setTimeout(() => {
        if (run !== checklistRun) return;
        setRowState(-1, i + 1);
        if (i === total - 1) complete();
      }, at + stepMs - 150));
    });
  }
  return true;
}

const destVoice = { rec: null, active: false, seq: 0, timer: null, query: '' };

function setDestVoiceHint(text = '') {
  if (!el.destVoiceHint) return;
  el.destVoiceHint.textContent = text;
  el.destVoiceHint.classList.toggle('hidden', !text);
}

function setDestVoiceUI(listening) {
  if (!el.destVoiceBtn) return;
  el.destVoiceBtn.classList.toggle('is-listening', listening);
  el.destVoiceBtn.setAttribute('aria-pressed', listening ? 'true' : 'false');
  el.destVoiceBtn.setAttribute('aria-label', listening ? 'Parar ditado do destino' : 'Ditar destino por voz');
  el.destVoiceBtn.title = listening ? 'Parar ditado do destino' : 'Ditar destino por voz';
}

function stopDestVoice(clearHint = false) {
  const rec = destVoice.rec;
  destVoice.rec = null;
  destVoice.active = false;
  if (rec) {
    rec.onstart = null;
    rec.onresult = null;
    rec.onerror = null;
    rec.onend = null;
    try { rec.abort(); } catch { /* ignore */ }
  }
  setDestVoiceUI(false);
  if (clearHint) setDestVoiceHint('');
  resumeVoiceAfterDictation();
}

// O ditado do destino usa o microfone sozinho; ao terminar, os comandos de voz voltam.
function resumeVoiceAfterDictation() {
  setTimeout(() => ensureVoiceRecognition(), 500);
}

function destVoiceErrorText(code) {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Permissão de microfone negada ou ditado indisponível neste navegador.';
    case 'audio-capture':
      return 'Nenhum microfone disponível para o ditado.';
    case 'no-speech':
      return 'Não ouvi nada. Toque no microfone e fale o destino.';
    case 'language-not-supported':
      return 'Este navegador não reconhece português no ditado. Use o microfone do teclado.';
    case 'network':
      return 'Serviço de voz indisponível. No Brave do computador, baixe o modelo de voz em Configurações > Privacidade (Brave 1.102+ com português). No celular, verifique o serviço de voz do Android ou use o microfone do teclado.';
    case 'aborted':
      return '';
    default:
      return `Não consegui usar o microfone agora${code ? ` (${code})` : ''}. Digite o destino pelo teclado.`;
  }
}

// Só a fala inteira: "Bar Sem Destino" continua sendo um lugar.
function isSkipDestCommand(text) {
  return /^(ir |iniciar |comecar |seguir |trajeto )?sem destino$/.test(normalizeVoiceText(text));
}

function startDestVoice() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    const msg = 'Ditado por voz não é oferecido neste navegador. Use o microfone do teclado para ditar o destino.';
    setDestVoiceHint(msg);
    showToast(msg, 4200);
    return;
  }
  try { el.destInput.blur(); } catch { /* ignore */ }
  stopDestVoice();
  stopVoiceRecognition({ keepActive: true });
  let rec;
  try {
    rec = new SR();
  } catch {
    const msg = 'O ditado não abriu neste navegador. Digite o destino.';
    setDestVoiceHint(msg);
    showToast(msg, 3600);
    return;
  }
  rec.lang = 'pt-BR';
  rec.continuous = false;
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  destVoice.rec = rec;
  destVoice.active = true;

  rec.onstart = () => {
    if (destVoice.rec !== rec) return;
    if (!destVoiceModalOpen()) openListeningModal();
    setDestVoiceUI(true);
    setDestVoiceHint('Ouvindo… fale o destino ou diga SEM DESTINO. Toque no microfone para parar.');
    setDestVoiceStatus('Fale o destino, SEM DESTINO ou CANCELAR.');
  };
  rec.onresult = (event) => {
    let finalText = '';
    let interim = '';
    for (let i = 0; i < event.results.length; i++) {
      const result = event.results[i];
      const text = (result[0]?.transcript || '').trim();
      if (!text) continue;
      if (result.isFinal) finalText += `${text} `;
      else interim += `${text} `;
    }
    const shown = `${finalText}${interim}`.trim();
    if (shown) {
      if (!destVoiceModalOpen()) openListeningModal();
      el.destVoiceText.textContent = shown;
      el.destInput.value = shown;
      state.selectedDestination = null;
      el.destSelected.classList.add('hidden');
      el.destClearBtn.classList.remove('hidden');
    }
    if (finalText.trim() && destVoice.rec === rec) {
      const heard = finalText.trim();
      if (isSkipDestCommand(heard)) {
        el.destInput.value = '';
        el.destVoiceSkipBtn.click();
        return;
      }
      if (/^(cancelar|fechar|sair|voltar)$/.test(normalizeVoiceText(heard))) {
        el.destInput.value = '';
        stopDestVoice(true);
        if (normalizeVoiceText(heard) !== 'cancelar') {
          cancelVoice();
          return;
        }
        askVoice({
          question: 'Cancelar o destino?',
          run: cancelVoice,
          onNo: () => {
            openListeningModal();
            startDestVoice();
          },
          cancelIsYes: true,
        });
        return;
      }
      el.destInput.value = heard;
      stopDestVoice();
      setDestVoiceHint('');
      openDestVoiceModal(heard);
    }
  };
  rec.onerror = (event) => {
    const msg = destVoiceErrorText(event?.error || '');
    if (msg) {
      setDestVoiceHint(msg);
      if (destVoiceModalOpen()) {
        setDestVoiceStatus(msg);
        el.destVoiceRetryBtn.disabled = false;
      } else {
        showToast(msg, 4200);
      }
    }
  };
  rec.onend = () => {
    if (destVoice.rec !== rec) return;
    destVoice.rec = null;
    destVoice.active = false;
    resumeVoiceAfterDictation();
    setDestVoiceUI(false);
    if (el.destVoiceHint?.textContent.startsWith('Ouvindo')) setDestVoiceHint('');
    // Terminou sem ouvir nada: a tela de escuta oferece tentar de novo.
    if (!destVoiceModalOpen()) openListeningModal();
    if (destVoiceModalOpen() && el.destVoiceTitle.textContent === 'DIGA SEU DESTINO') {
      setDestVoiceStatus('Não ouvi nada. Diga REPETIR ou SEM DESTINO.');
      el.destVoiceRetryBtn.disabled = false;
    }
  };
  try {
    rec.start();
    setDestVoiceUI(true);
    setDestVoiceHint('Abrindo microfone…');
  } catch (err) {
    destVoice.rec = null;
    destVoice.active = false;
    resumeVoiceAfterDictation();
    setDestVoiceUI(false);
    const msg = err?.name === 'NotAllowedError'
      ? 'Permissão de microfone negada para o ditado.'
      : 'O ditado não abriu. Digite o destino.';
    setDestVoiceHint(msg);
    showToast(msg, 3600);
  }
}

function closeDestVoiceModal({ restoreFocus = true } = {}) {
  if (destVoice.timer) {
    clearTimeout(destVoice.timer);
    destVoice.timer = null;
  }
  destVoice.seq += 1;
  if (!el.destVoiceModal || el.destVoiceModal.classList.contains('hidden')) return;
  el.destVoiceModal.classList.add('hidden');
  document.body.classList.remove('voice-modal-open');
  if (restoreFocus) {
    setTimeout(() => { try { el.destVoiceBtn?.focus({ preventScroll: true }); } catch { /* ignore */ } }, 30);
  }
}

const voiceCmd = {
  active: false,
  mode: 'wake',
  rec: null,
  timer: null,
  menuTimer: null,
  suppressUntil: 0,
  lastText: '',
  warnedUnsupported: false,
  lastErrorToast: 0,
};

function normalizeVoiceText(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function voiceMenuOpen() {
  return Boolean(el.voiceMenuModal) && !el.voiceMenuModal.classList.contains('hidden');
}

function setVoiceMenuStatus(text = '') {
  if (el.voiceMenuStatus) el.voiceMenuStatus.textContent = text;
}

function setVoiceMenuTranscript(text = '') {
  if (!el.voiceMenuTranscript) return;
  const value = String(text || '').trim();
  el.voiceMenuTranscript.textContent = value;
  el.voiceMenuTranscript.classList.toggle('hidden', !value);
}

function updateVoiceMenuUI() {
  const trip = state.activeTrip;
  const paused = trip?.status === 'paused';
  if (el.voiceMenuPauseBtn) el.voiceMenuPauseBtn.textContent = paused ? 'RETOMAR' : 'PAUSAR';
  if (el.voiceMenuPointBtn) el.voiceMenuPointBtn.disabled = !trip || paused;
  if (el.voiceMenuVideoBtn) el.voiceMenuVideoBtn.textContent = isTransmitting() ? 'PARAR VÍDEO' : 'VÍDEO';
}

function resetVoiceMenuAutoClose(ms = 30000) {
  if (voiceCmd.menuTimer) clearTimeout(voiceCmd.menuTimer);
  voiceCmd.menuTimer = setTimeout(() => {
    voiceCmd.menuTimer = null;
    if (voiceMenuOpen()) {
      closeVoiceMenu({ restoreFocus: false });
      showToast('Menu por voz fechado', 2200);
    }
  }, ms);
}

function closeVoiceMenu({ restoreFocus = false, keepMode = false } = {}) {
  if (voiceCmd.menuTimer) {
    clearTimeout(voiceCmd.menuTimer);
    voiceCmd.menuTimer = null;
  }
  if (!voiceMenuOpen()) {
    if (!keepMode) setVoiceMode('wake');
    return;
  }
  el.voiceMenuModal.classList.add('hidden');
  if (!stageDecisionModalOpen() && !destVoiceModalOpen()) document.body.classList.remove('voice-modal-open');
  setVoiceMenuTranscript('');
  if (!keepMode) setVoiceMode('wake');
  if (restoreFocus) {
    setTimeout(() => { try { el.voiceMenuCloseBtn?.focus({ preventScroll: true }); } catch { /* ignore */ } }, 30);
  }
}

// force: perguntas que o motorista precisa ouvir, mesmo com os avisos falados desligados.
function voiceSay(text, { interrupt = true, force = false } = {}) {
  if (!text) return;
  const volume = state.settings.volume;
  if ((state.settings.voice || force) && volume > 0 && 'speechSynthesis' in window) {
    voiceCmd.suppressUntil = Date.now() + Math.max(900, text.length * 95 + 550);
    muteMicFor(text.length * 90 + 600);
    audio.speak(text, {
      volume,
      interrupt,
      onend: () => { voiceCmd.suppressUntil = Date.now() + 250; },
    });
  } else {
    voiceCmd.suppressUntil = Date.now() + 250;
  }
}

// Na tela cheia o checklist não aparece; nesse caso ele não pode segurar os comandos.
function voiceCommandsBlocked() {
  return isShown(el.checklistModal);
}

function renderMicPill(on) {
  el.micPill.classList.toggle('is-green', on);
  el.micPill.classList.toggle('is-red', !on);
  const label = on ? 'Voz funcionando: ouvindo os comandos' : 'Voz parada: toque para ver o motivo';
  el.micPill.setAttribute('aria-label', label);
  el.micPill.title = label;
}

// Microfone do rodapé. O reconhecimento reinicia sozinho: só fica vermelho se a pausa durar.
let micOffTimer = null;
function setVoiceListening(on) {
  if (on) {
    clearTimeout(micOffTimer);
    micOffTimer = null;
    renderMicPill(true);
  } else if (!micOffTimer) {
    micOffTimer = setTimeout(() => {
      micOffTimer = null;
      renderMicPill(false);
    }, 1500);
  }
}

function stopVoiceRecognition({ keepActive = false } = {}) {
  setVoiceListening(false);
  if (voiceCmd.timer) {
    clearTimeout(voiceCmd.timer);
    voiceCmd.timer = null;
  }
  const rec = voiceCmd.rec;
  voiceCmd.rec = null;
  if (rec) {
    rec.onstart = null;
    rec.onresult = null;
    rec.onerror = null;
    rec.onend = null;
    try { rec.abort(); } catch { /* ignore */ }
  }
  if (!keepActive) voiceCmd.active = false;
}

function denyVoiceCommands() {
  setVoiceListening(false);
  voiceCmd.active = false;
  voiceCmd.rec = null;
  closeVoiceMenu({ restoreFocus: false });
  showToast('Permissão de microfone negada para comandos de voz.', 4200, 'alert');
  voiceTraining.denied = true;
  renderVoiceTrainingStatus();
}

// pure = false: havia fala fora da lista no meio. É conversa, não comando.
function onVoiceTranscript(finalText, interim = '', pure = true) {
  if (Date.now() < voiceCmd.suppressUntil) return;
  const shown = `${finalText} ${interim}`.trim();
  if (voiceTraining.active) {
    hearVoiceTraining(shown, finalText);
    return;
  }
  if (shown && voiceMenuOpen() && voiceCmd.mode !== 'wake') setVoiceMenuTranscript(shown);
  if (shown && pointDraft && voiceCmd.mode === 'point') setVoiceFit('pointText', shown);
  if (finalText && pure) {
    voiceCmd.lastText = finalText;
    if (voiceMenuOpen()) resetVoiceMenuAutoClose();
    handleVoiceFinalText(finalText);
  }
}

// A lista fechada de palavras vale em tudo, menos na descrição do ponto, que é fala livre.
function setVoiceMode(mode) {
  voiceCmd.mode = mode;
  voiceCmd.rec?.setFree?.(mode === 'point');
}

function startOfflineRecognition() {
  const rec = listenOffline({
    free: voiceCmd.mode === 'point',
    // Enquanto o app fala, o microfone é ignorado: senão a própria voz vira comando.
    isMuted: () => Date.now() < voiceCmd.suppressUntil || Boolean(window.speechSynthesis?.speaking),
    onText: (text, isFinal, pure) => {
      if (voiceCmd.rec !== rec) return;
      if (isFinal) onVoiceTranscript(text, '', pure);
      else onVoiceTranscript('', text);
    },
    onListening: (on) => {
      if (voiceCmd.rec === rec) setVoiceListening(on);
    },
    onError: (code) => {
      if (voiceCmd.rec !== rec) return;
      setVoiceListening(false);
      if (code === 'not-allowed') {
        denyVoiceCommands();
        return;
      }
      voiceCmd.rec = null;
      clearTimeout(voiceCmd.timer);
      voiceCmd.timer = setTimeout(() => {
        voiceCmd.timer = null;
        ensureVoiceRecognition();
      }, 3000);
    },
  });
  voiceCmd.rec = rec;
}

function ensureVoiceRecognition() {
  if (!voiceCmd.active || voiceCmd.rec || document.hidden) return;
  if (destVoice.active) return;
  if (offlineVoiceStatus() === 'ready') {
    startOfflineRecognition();
    return;
  }
  // Reserva: voz do navegador, que depende de internet. Só durante o trajeto ou o treino.
  const trip = state.activeTrip;
  if (!voiceTraining.active && (!trip || trip.status === 'finished')) return;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return;
  let rec;
  try {
    rec = new SR();
  } catch {
    voiceCmd.active = false;
    showToast('Comandos de voz indisponíveis neste navegador', 3600, 'alert');
    return;
  }
  rec.lang = 'pt-BR';
  rec.continuous = true;
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  voiceCmd.rec = rec;

  rec.onstart = () => {
    // Sem internet esta voz abre o microfone mas não reconhece nada.
    if (voiceCmd.rec === rec && navigator.onLine && !voiceCmd.netFailed) setVoiceListening(true);
  };

  rec.onresult = (event) => {
    if (voiceCmd.rec !== rec) return;
    voiceCmd.netFailed = false;
    setVoiceListening(true);
    let finalText = '';
    let interim = '';
    for (let i = event.resultIndex || 0; i < event.results.length; i++) {
      const result = event.results[i];
      const text = (result[0]?.transcript || '').trim();
      if (!text) continue;
      if (result.isFinal) finalText += `${text} `;
      else interim += `${text} `;
    }
    onVoiceTranscript(finalText.trim(), interim.trim());
  };

  rec.onerror = (event) => {
    if (voiceCmd.rec !== rec) return;
    const code = event?.error || '';
    if (code === 'not-allowed' || code === 'service-not-allowed') {
      denyVoiceCommands();
      return;
    }
    if (code === 'no-speech') voiceCmd.netFailed = false;
    if (code === 'no-speech' || code === 'aborted') return;
    if (code === 'network') voiceCmd.netFailed = true;
    setVoiceListening(false);
    if (Date.now() - voiceCmd.lastErrorToast > 25000) {
      voiceCmd.lastErrorToast = Date.now();
      if (code === 'audio-capture') showToast('Microfone ocupado: comandos de voz tentando reconectar…', 3000);
      else if (code === 'network') showToast('Voz sem internet: comandos de voz tentando reconectar…', 3000);
    }
  };

  rec.onend = () => {
    if (voiceCmd.rec !== rec) return;
    voiceCmd.rec = null;
    setVoiceListening(false);
    if (!voiceCmd.active) return;
    const current = state.activeTrip;
    if (!current || current.status === 'finished' || document.hidden || destVoice.active) return;
    if (voiceCmd.timer) clearTimeout(voiceCmd.timer);
    voiceCmd.timer = setTimeout(() => {
      voiceCmd.timer = null;
      ensureVoiceRecognition();
    }, 450);
  };

  try {
    rec.start();
  } catch {
    voiceCmd.rec = null;
    if (!voiceCmd.timer) {
      voiceCmd.timer = setTimeout(() => {
        voiceCmd.timer = null;
        ensureVoiceRecognition();
      }, 1500);
    }
  }
}

// Barra de atualização da voz (boas-vindas, tela VOZ e ajustes). Só aparece se o pacote ainda não estava no aparelho.
function renderVoiceLoad() {
  const status = offlineVoiceStatus();
  const progress = offlineVoiceProgress();
  const percent = Math.floor((progress ?? 0) * 100);
  const installing = progress === 1;
  let text = installing ? 'Instalando a voz…' : `Atualizando a voz… ${percent}%`;
  if (status === 'ready') text = 'Voz atualizada ✓';
  if (status === 'error') text = 'A atualização da voz continua quando houver internet.';
  document.querySelectorAll('[data-voice-load]').forEach((box) => {
    box.classList.toggle('hidden', progress === null && status !== 'error');
    box.classList.toggle('is-done', status === 'ready');
    box.querySelector('span').textContent = text;
    const bar = box.querySelector('progress');
    bar.classList.toggle('hidden', status !== 'loading');
    // Sem valor, a barra fica em movimento: a instalação não informa quanto falta.
    if (installing) bar.removeAttribute('value');
    else bar.value = percent;
  });
}

function renderVoiceEngineInfo() {
  const text = {
    idle: 'Voz sem internet: preparada na primeira vez que os comandos forem usados.',
    loading: 'Voz sem internet: preparando…',
    ready: 'Voz sem internet: pronta neste aparelho.',
    error: 'Voz sem internet: não foi possível baixar ou abrir o pacote. O app tenta de novo quando houver internet.',
  };
  renderVoiceLoad();
  el.voiceEngineInfo.textContent = offlineVoiceSupported()
    ? text[offlineVoiceStatus()]
    : 'Este navegador não roda a voz sem internet; os comandos usam a voz do navegador.';
}

onOfflineVoiceStatus((status) => {
  renderVoiceEngineInfo();
  renderVoiceTrainingStatus();
  if (status !== 'ready' || !voiceCmd.active) return;
  // Motor pronto: troca a voz do navegador pela offline.
  stopVoiceRecognition({ keepActive: true });
  ensureVoiceRecognition();
});

// Fora do trajeto só escuta se o microfone já foi liberado; quem pede a permissão é o início do trajeto ou o ajuste.
async function startIdleVoice({ askPermission = false } = {}) {
  if (!state.settings.voiceCommands || voiceCmd.active || !offlineVoiceSupported()) return;
  if (!askPermission) {
    try {
      const permission = await navigator.permissions.query({ name: 'microphone' });
      if (permission.state !== 'granted') return;
    } catch {
      return;
    }
  }
  startVoiceCommands();
}

function startVoiceCommands() {
  if (!state.settings.voiceCommands) return;
  loadOfflineVoice();
  if (voiceCmd.active) {
    ensureVoiceRecognition();
    return;
  }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR && !offlineVoiceSupported()) {
    if (!voiceCmd.warnedUnsupported) {
      voiceCmd.warnedUnsupported = true;
      showToast('Comandos de voz não disponíveis neste navegador', 3600);
    }
    return;
  }
  if (destVoice.active) stopDestVoice(true);
  voiceCmd.active = true;
  setVoiceMode('wake');
  ensureVoiceRecognition();
  if (state.activeTrip) showToast('Voz ativa: diga FOTO, MARCAR PONTO ou MENU', 3200);
}

function stopVoiceCommands() {
  stopVoiceRecognition({ keepActive: false });
  closeVoiceMenu({ restoreFocus: false });
  setVoiceMode('wake');
  setVoiceMenuTranscript('');
}

/* ---------- Tela VOZ: lista dos comandos e treino ---------- */

const VOICE_TRAIN_KEY = 'veloff.voice.trained';
const voiceTraining = { active: false, denied: false, heard: new Set() };
const TRAIN_WORDS = new Set(VOICE_WORDS.map(normalizeVoiceText));

function renderVoiceTrainingStatus() {
  if (!voiceTraining.active) return;
  const off = !state.settings.voiceCommands;
  const text = {
    idle: 'Preparando a voz…',
    loading: 'Preparando a voz…',
    ready: 'Ouvindo… fale uma palavra da lista.',
    error: 'Não consegui preparar a voz. Confira a internet e abra esta tela de novo.',
  };
  let status = offlineVoiceSupported() ? text[offlineVoiceStatus()] : 'Ouvindo pela voz do navegador, que precisa de internet.';
  if (voiceTraining.denied) status = 'Microfone bloqueado. Libere o microfone nas permissões do navegador e abra esta tela de novo.';
  if (off) status = 'Os comandos de voz estão desligados.';
  $id('voiceTrainStatus').textContent = status;
  $id('voiceTrainEnableBtn').classList.toggle('hidden', !off);
}

function renderVoiceTrainingMarks() {
  const { heard } = voiceTraining;
  $id('voiceTrainList').querySelectorAll('.voice-train-item').forEach((item) => {
    let any = false;
    item.querySelectorAll('[data-voice-word]').forEach((chip) => {
      const ok = heard.has(chip.dataset.voiceWord);
      any ||= ok;
      chip.classList.toggle('is-heard', ok);
      chip.querySelector('.tick').textContent = ok ? '✓' : '';
    });
    item.classList.toggle('is-heard', any);
  });
  const total = TRAIN_WORDS.size;
  $id('voiceTrainCount').textContent = heard.size === total
    ? `Todas as ${total} palavras reconhecidas!`
    : `${heard.size} de ${total} palavras reconhecidas`;
}

function hearVoiceTraining(shown, finalText) {
  if (shown) $id('voiceTrainHeard').textContent = `Ouvi: ${shown}`;
  // Há comandos de duas palavras: procura cada um na frase, na ordem em que foram falados.
  const phrase = ` ${normalizeVoiceText(finalText)} `;
  const words = [...TRAIN_WORDS].filter((word) => phrase.includes(` ${word} `))
    .sort((a, b) => phrase.indexOf(` ${a} `) - phrase.indexOf(` ${b} `));
  if (!words.length) return;
  // FECHAR vale em qualquer janela, inclusive nesta. O atraso deixa ver a palavra ficar verde.
  if (/^(fechar|fechar janela|sair)$/.test(phrase.trim())) setTimeout(() => { if (voiceTraining.active) closeSheets(); }, 900);
  words.forEach((word) => voiceTraining.heard.add(word));
  try { localStorage.setItem(VOICE_TRAIN_KEY, JSON.stringify([...voiceTraining.heard])); } catch { /* modo privado */ }
  renderVoiceTrainingMarks();
  vibrate(20);
  $id('voiceTrainList').querySelector(`[data-voice-word="${words.at(-1)}"]`)
    ?.closest('.voice-train-item').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function openVoiceTraining() {
  closeVoiceMenu({ restoreFocus: false });
  openSheet('voiceSheet');
  let saved = [];
  try { saved = JSON.parse(localStorage.getItem(VOICE_TRAIN_KEY)) || []; } catch { /* recomeça do zero */ }
  voiceTraining.heard = new Set(saved.filter((word) => TRAIN_WORDS.has(word)));
  voiceTraining.active = true;
  voiceTraining.denied = false;
  $id('voiceTrainHeard').textContent = '';
  $id('voiceTrainList').innerHTML = VOICE_COMMANDS.map((command, i) => `${command.group === VOICE_COMMANDS[i - 1]?.group ? '' : `<h3 class="voice-train-group">${escapeHtml(command.group)}</h3>`}<div class="voice-train-item">
      <div class="voice-train-name"><b>${escapeHtml(command.title)}</b><small>${escapeHtml(command.when)}</small></div>
      <p>${escapeHtml(command.desc)}</p>
      <div class="voice-train-words">${command.words.map((word) => `<span class="voice-word" data-voice-word="${normalizeVoiceText(word)}">${escapeHtml(word)}<i class="tick"></i></span>`).join('')}</div>
    </div>`).join('');
  renderVoiceTrainingMarks();
  startVoiceCommands();
  renderVoiceTrainingStatus();
}

// Chamado ao fechar qualquer folha: os comandos voltam a valer.
function stopVoiceTraining() {
  if (!voiceTraining.active) return;
  voiceTraining.active = false;
  voiceCmd.lastText = '';
  // A voz do navegador só fica ligada fora do trajeto durante o treino.
  if (!state.activeTrip && offlineVoiceStatus() !== 'ready') stopVoiceRecognition({ keepActive: true });
}

function enableVoiceFromTraining() {
  state.settings = normalizeSettings({ ...state.settings, voiceCommands: true });
  saveSettingsLocal(state.settings);
  el.voiceCommandsCheck.checked = true;
  startVoiceCommands();
  renderVoiceTrainingStatus();
}

function openVoiceMenu({ announce = true } = {}) {
  const trip = state.activeTrip;
  if (!trip || trip.status === 'finished') {
    showToast('Inicie um trajeto para usar o menu por voz');
    return;
  }
  if (destVoice.active) stopDestVoice(true);
  if (!voiceCmd.active) startVoiceCommands();
  setVoiceMode('menu');
  if (el.voiceMenuModal) {
    el.voiceMenuModal.classList.remove('hidden');
    document.body.classList.add('voice-modal-open');
  }
  updateVoiceMenuUI();
  setVoiceMenuTranscript(voiceCmd.lastText);
  setVoiceMenuStatus('Ouvindo… diga parar, pausar, vídeo, ponto ou foto.');
  resetVoiceMenuAutoClose(30000);
  ensureVoiceRecognition();
  if (announce) voiceSay('Menu aberto.');
}

function askVoiceEndConfirm() {
  if (!state.activeTrip) return;
  askVoice({ question: 'Encerrar o trajeto?', run: finishTrip });
}

/* ---------- Ponto por voz: descrição livre, fotos opcionais, SALVAR ou CANCELAR ---------- */

const POINT_ASK_MS = 15000;
const POINT_GIVE_UP_MS = 45000;
let pointDraft = null;

function setPointStatus(text) {
  $id('pointStatus').textContent = text;
}

// Sem resposta: pergunta de novo uma vez e depois desiste, para não cobrir o velocímetro.
function restartPointTimers() {
  clearTimeout(pointDraft.askTimer);
  clearTimeout(pointDraft.endTimer);
  pointDraft.askTimer = setTimeout(askPoint, POINT_ASK_MS);
  pointDraft.endTimer = setTimeout(() => closePointModal('Ponto não salvo: fiquei sem resposta.'), POINT_GIVE_UP_MS);
}

function askPoint() {
  const { note, shots } = pointDraft;
  const photos = shots ? ` ${shots} ${shots === 1 ? 'foto' : 'fotos'}.` : '';
  if (note) {
    setPointStatus(`${photos.trim()} Diga SALVAR, FOTO ou CANCELAR.`.trim());
    voiceSay(`${note}. Salvar ou cancelar?`, { force: true });
  } else {
    setPointStatus(`${photos.trim()} Fale o que é, ou diga SALVAR, FOTO ou CANCELAR.`.trim());
    voiceSay('O que é este ponto?', { force: true });
  }
}

function enterVoicePointMode() {
  const trip = state.activeTrip;
  if (!trip || pointDraft) return;
  const fix = state.speed.lastFix;
  const problem = trip.status !== 'active' ? 'Retome o trajeto antes de marcar um ponto.'
    : !fix ? 'Aguardando sinal de GPS.'
      : state.activePoints.length >= MAX_TRACK ? 'Limite de pontos atingido.' : '';
  if (problem) {
    showToast(problem, 3600);
    voiceSay(problem);
    return;
  }
  closeVoiceMenu({ restoreFocus: false });
  // O lugar é o de agora: até a pessoa terminar de falar, o carro já andou.
  pointDraft = { id: uuid(), trip, pointSeq: recordPointHere(trip, fix).seq, lat: fix.lat, lon: fix.lon, note: '', shots: 0 };
  $id('pointModal').classList.remove('hidden');
  $id('pointTitle').textContent = 'O que é este ponto?';
  setVoiceFit('pointText', '');
  if (!voiceCmd.active) startVoiceCommands();
  setVoiceMode('point');
  ensureVoiceRecognition();
  vibrate(18);
  askPoint();
  restartPointTimers();
}

function closePointModal(message = '') {
  if (!pointDraft) return;
  clearTimeout(pointDraft.askTimer);
  clearTimeout(pointDraft.endTimer);
  pointDraft = null;
  $id('pointModal').classList.add('hidden');
  setVoiceMode('wake');
  if (message) {
    showToast(message, 3600);
    voiceSay(message, { force: true });
  }
}

function retryPoint() {
  pointDraft.note = '';
  $id('pointTitle').textContent = 'O que é este ponto?';
  setVoiceFit('pointText', '');
  setVoiceMode('point');
  askPoint();
  restartPointTimers();
}

async function savePoint() {
  const draft = pointDraft;
  closePointModal();
  if (state.activeTrip !== draft.trip) {
    showToast('O trajeto terminou antes de salvar o ponto.', 3600, 'alert');
    return;
  }
  await saveMark(draft);
  voiceSay('Ponto salvo.');
}

// "buraco na pista foto" e "buraco na pista salvar": a última palavra é comando; "foto da ponte" é descrição.
function hearPoint(raw) {
  let note = String(raw).replace(/\s+/g, ' ').trim().slice(0, 400);
  const norm = normalizeVoiceText(note);
  if (/^(cancelar|fechar|sair|voltar|desfazer)$/.test(norm)) {
    closePointModal('Ponto cancelado.');
    return;
  }
  const tail = note.match(/(?:^|\s)(salvar|(?:tirar |tira )?fotos?)[\s.,!]*$/i);
  if (tail) note = note.slice(0, tail.index).trim();
  if (note) {
    pointDraft.note = note;
    $id('pointTitle').textContent = 'Você disse';
    // Daqui em diante só comandos: SALVAR, FOTO, REPETIR ou CANCELAR.
    setVoiceMode('wake');
  }
  setVoiceFit('pointText', pointDraft.note);
  restartPointTimers();
  if (tail && /salvar/i.test(tail[1])) savePoint().catch(() => {});
  else if (tail) takePhotos();
  else askPoint();
}

async function voicePauseAction() {
  const trip = state.activeTrip;
  if (!trip) return;
  if (trip.status === 'paused') {
    await resumeTrip();
    voiceSay('Trajeto retomado.');
    if (voiceMenuOpen()) {
      updateVoiceMenuUI();
      setVoiceMenuStatus('Trajeto retomado. Diga parar, pausar, vídeo ou ponto.');
      resetVoiceMenuAutoClose();
    }
    return;
  }
  await pauseTrip('Trajeto pausado por comando de voz');
  voiceSay('Trajeto pausado.');
  if (voiceMenuOpen()) {
    updateVoiceMenuUI();
    setVoiceMenuStatus('Trajeto pausado. Diga retomar ou parar.');
    resetVoiceMenuAutoClose();
  }
}

async function voiceToggleVideo() {
  const trip = state.activeTrip;
  if (!trip) return;
  if (isTransmitting()) {
    if (state.whip.phase === 'starting') {
      setVoiceMenuStatus('O vídeo está iniciando. Aguarde para parar.');
      return;
    }
    setVoiceMenuStatus('Parando vídeo…');
    try { await stopWhipBroadcast('comando de voz'); } catch { /* ignore */ }
    updateVoiceMenuUI();
    setVoiceMenuStatus('Vídeo parado. Diga parar, pausar, vídeo ou ponto.');
    resetVoiceMenuAutoClose();
    showToast('Vídeo encerrado');
    voiceSay('Vídeo parado.');
    return;
  }
  setVoiceMenuStatus('Iniciando vídeo…');
  updateVoiceMenuUI();
  stopVoiceRecognition({ keepActive: true });
  try {
    const ok = await fetchWhipFresh();
    if (ok) await startWhipBroadcast();
  } catch { /* ignore */ }
  updateVoiceMenuUI();
  const started = isTransmitting();
  if (started) {
    showToast('Vídeo iniciado');
    if (voiceMenuOpen()) {
      setVoiceMenuStatus('Vídeo iniciado. Diga parar, pausar, vídeo ou ponto.');
      resetVoiceMenuAutoClose();
      voiceSay('Vídeo iniciado.');
    }
  } else {
    showToast('Não consegui iniciar o vídeo', 3600, 'alert');
    if (voiceMenuOpen()) {
      setVoiceMenuStatus('Não consegui iniciar o vídeo. Diga parar, pausar, vídeo ou ponto.');
      resetVoiceMenuAutoClose();
      voiceSay('Não consegui iniciar o vídeo.');
    }
  }
  setTimeout(() => ensureVoiceRecognition(), 700);
}

async function handleVoiceMenuCommand(norm) {
  if (!state.activeTrip) {
    closeVoiceMenu({ restoreFocus: false });
    return;
  }
  if (/\b(video|camera|transmissao|transmitir)\b/.test(norm)) {
    await voiceToggleVideo();
    return;
  }
  if (/\b(fechar|cancelar|sair|dispensar)\b/.test(norm)) {
    closeVoiceMenu({ restoreFocus: false });
    showToast('Menu por voz fechado', 2200);
    return;
  }
  if (/\b(retomar|continuar|resumir)\b/.test(norm)) {
    if (state.activeTrip.status === 'paused') {
      await voicePauseAction();
    } else {
      setVoiceMenuStatus('O trajeto já está em andamento. Diga parar, pausar, vídeo ou ponto.');
      resetVoiceMenuAutoClose();
    }
    return;
  }
  if (/\b(pausar|pausa)\b/.test(norm)) {
    await voicePauseAction();
    return;
  }
  if (/\b(parar|encerrar|finalizar|terminar|fim)\b/.test(norm)) {
    askVoiceEndConfirm();
    return;
  }
  if (/\b(ponto|marcar|anotar|observacao)\b/.test(norm)) {
    enterVoicePointMode();
    return;
  }
  setVoiceMenuStatus('Não entendi. Diga parar, pausar, vídeo ou ponto.');
  resetVoiceMenuAutoClose();
  voiceSay('Não entendi.');
}

/* ---------- Perguntas de sim ou não ---------- */

const ASK_TIMEOUT_MS = 20000;
let voiceAsk = null;

// cancelIsYes: em "Cancelar o destino?", repetir CANCELAR confirma; em "Encerrar?", CANCELAR desiste.
function askVoice({ question, run, onNo = null, cancelIsYes = false }) {
  closeVoiceMenu({ restoreFocus: false });
  closeVoiceAsk();
  voiceAsk = { run, onNo, cancelIsYes, timer: setTimeout(() => answerVoiceAsk(false), ASK_TIMEOUT_MS) };
  $id('voiceAskModal').classList.remove('hidden');
  setVoiceFit('voiceAskText', question);
  ensureVoiceRecognition();
  voiceSay(question, { force: true });
}

function closeVoiceAsk() {
  clearTimeout(voiceAsk?.timer);
  voiceAsk = null;
  $id('voiceAskModal').classList.add('hidden');
}

function answerVoiceAsk(yes) {
  const ask = voiceAsk;
  closeVoiceAsk();
  if (yes) Promise.resolve(ask?.run()).catch(() => showToast('Não consegui concluir', 3600, 'alert'));
  else ask?.onNo?.();
}

const YES_WORDS = new Set(['sim', 'confirmar', 'confirmo', 'pode', 'encerrar', 'finalizar', 'parar']);
const NO_WORDS = new Set(['nao', 'nada', 'espera', 'aguarde', 'voltar', 'fechar', 'sair']);

// Conversa no carro não pode responder a pergunta: todas as palavras precisam ser de resposta.
function hearVoiceAsk(norm) {
  const words = norm.split(' ');
  const isCancel = (word) => word === 'cancelar';
  if (words.every((word) => NO_WORDS.has(word) || (isCancel(word) && !voiceAsk.cancelIsYes))) answerVoiceAsk(false);
  else if (words.every((word) => YES_WORDS.has(word) || (isCancel(word) && voiceAsk.cancelIsYes))) answerVoiceAsk(true);
}

/* ---------- Desfazer: a última ação pode ser cancelada por voz ---------- */

const UNDO_MS = 3 * 60000;
let lastAction = null;

function setLastAction(question, run) {
  lastAction = { question, run, until: Date.now() + UNDO_MS };
}

function undoTarget() {
  if (!lastAction || Date.now() > lastAction.until) return null;
  const { question, run } = lastAction;
  return {
    question,
    run: async () => {
      await run();
      lastAction = null;
    },
  };
}

// Nas outras janelas, CANCELAR só fecha o que está aberto.
const UNDO_LAYERS = new Set(['main', 'voiceMenu', 'menuSheet', 'tripSheet', 'summarySheet', 'stage', 'data', 'checklist']);

// O que CANCELAR desfaz: primeiro o que está na tela, depois a última ação, por fim o trajeto.
function cancelTarget(layer) {
  if (layer === 'dest') return { question: 'Cancelar o destino?', run: cancelVoice };
  if (layer === 'startSheet') return { question: 'Cancelar o novo trajeto?', run: () => closeSheets() };
  if (layer === 'config') return { question: 'Sair dos ajustes sem salvar?', run: closeConfigPanel };
  if (!UNDO_LAYERS.has(layer)) return null;
  const { phase } = state.whip;
  if (phase === 'starting' || phase === 'connecting') {
    return { question: 'Cancelar a transmissão?', run: () => stopWhipBroadcast('comando de voz') };
  }
  const undo = undoTarget();
  if (undo) return undo;
  if (layer !== 'main') return null;
  if (phase === 'live') return { question: 'Parar a transmissão?', run: () => stopWhipBroadcast('comando de voz') };
  return null;
}

/* ---------- Onde estou ---------- */

const WHERE_CLOSE_MS = 25000;
let whereTimer = null;

function closeWhere() {
  clearTimeout(whereTimer);
  $id('whereModal').classList.add('hidden');
}

async function showWhere() {
  const modal = $id('whereModal');
  const fix = recentFix();
  modal.classList.remove('hidden');
  clearTimeout(whereTimer);
  whereTimer = setTimeout(closeWhere, WHERE_CLOSE_MS);
  if (!fix) {
    $id('whereStatus').textContent = '';
    setVoiceFit('whereText', 'Sem sinal de GPS');
    voiceSay('Estou sem sinal de GPS. Ainda não sei onde você está.', { force: true });
    return;
  }
  const coords = `${fix.lat.toFixed(5)}, ${fix.lon.toFixed(5)}`;
  $id('whereStatus').textContent = coords;
  setVoiceFit('whereText', 'Procurando…');
  const place = navigator.onLine ? await Promise.race([
    reverseStreet(fix.lat, fix.lon).catch(() => null),
    new Promise((resolve) => setTimeout(() => resolve(null), 7000)),
  ]) : null;
  if (modal.classList.contains('hidden')) return;
  clearTimeout(whereTimer);
  whereTimer = setTimeout(closeWhere, WHERE_CLOSE_MS);
  if (place?.name) {
    const parts = [...new Set([place.road, place.suburb, place.name, place.state].filter(Boolean))];
    setVoiceFit('whereText', parts.join('\n'));
    voiceSay(`Você está em: ${parts.join(', ')}.`, { force: true });
    return;
  }
  const city = cityLabel(state.currentCity || state.activeTrip?.currentCity);
  setVoiceFit('whereText', city ? `Perto de ${city}\n${coords.replace(', ', '\n')}` : coords.replace(', ', '\n'));
  $id('whereStatus').textContent = 'Sem internet para achar a rua.';
  voiceSay(`Não consegui achar a rua sem internet. ${city ? `A última cidade foi ${city}.` : 'As coordenadas estão na tela.'}`, { force: true });
}

/* ---------- Comandos de voz: cada um vale só na tela em que o botão aparece ---------- */

function isShown(node) {
  return Boolean(node) && !node.disabled && node.getClientRects().length > 0;
}

// Letra no maior tamanho que cabe na área: o celular fica longe de quem dirige.
function setVoiceFit(id, text) {
  const node = $id(id);
  node.textContent = text;
  // Palavra inteira enquanto der; só quebra no meio se não couber nem na menor letra.
  node.style.overflowWrap = 'normal';
  let size = Math.min(160, innerWidth * 0.24, innerHeight * 0.24);
  node.style.fontSize = `${size}px`;
  while (size > 22 && (node.scrollHeight > node.clientHeight + 1 || node.scrollWidth > node.clientWidth + 1)) {
    size *= 0.92;
    node.style.fontSize = `${size}px`;
  }
  node.style.overflowWrap = '';
}

// A janela que está na frente. 'main' = velocímetro, com ou sem a câmera aberta.
function voiceLayer() {
  if (document.getElementById('welcomeRoot') || document.getElementById('plateGateRoot')) return 'gate';
  if (document.getElementById('tourRoot')) return 'tour';
  if (document.querySelector('dialog.photo-viewer[open]')) return 'viewer';
  if (pointDraft) return 'point';
  if (isShown($id('whereModal'))) return 'where';
  if (voiceMenuOpen()) return 'voiceMenu';
  if (stageDecisionModalOpen()) return 'stage';
  if (destVoiceModalOpen()) return 'dest';
  if (isShown(el.checklistModal)) return 'checklist';
  if (activeSheetId) return activeSheetId;
  if (isShown(el.configPanel)) return 'config';
  if (isShown(el.historyPanel)) return 'history';
  if (isShown(el.dataPanel)) return 'data';
  return 'main';
}

function layerRoot(layer) {
  if (layer === 'viewer') return document.querySelector('dialog.photo-viewer[open]');
  return { config: el.configPanel, history: el.historyPanel, data: el.dataPanel }[layer] || $id(layer);
}

// Devolve a ação de tocar no primeiro botão visível; null se ele não está na tela.
function tap(selector, root = document) {
  const button = [...root.querySelectorAll(selector)].find(isShown);
  return button ? () => button.click() : null;
}

// Item do menu de opções: só existe com o menu aberto.
function menuItem(layer, targetId) {
  return layer === 'menuSheet' ? tap(`[data-menu-target="${targetId}"]`, $id('menuSheet')) : null;
}

function fromMenu(layer, targetId) {
  if (layer !== 'menuSheet') return null;
  return () => {
    closeSheets({ skipAnim: true });
    $id(targetId).click();
  };
}

// Na tela cheia as folhas ficam escondidas: sai dela antes de abrir outra tela.
function openFromVoice(open) {
  return () => {
    closeVoiceMenu({ restoreFocus: false });
    exitFocusMode();
    closeSheets({ skipAnim: true });
    open();
  };
}

const TRIP_LAYERS = new Set(['main', 'voiceMenu', 'menuSheet', 'tripSheet', 'stage', 'data']);

// Comando do trajeto: fecha a folha que estiver na frente e age, sem sair da tela cheia.
function onTrip(layer, act) {
  const trip = state.activeTrip;
  if (!trip || trip.status === 'finished' || !TRIP_LAYERS.has(layer)) return null;
  return () => {
    closeVoiceMenu({ restoreFocus: false });
    if (activeSheetId) closeSheets({ skipAnim: true });
    if (layer === 'data') applyDataPanelOpen(false);
    return act(trip);
  };
}

function closeLayer(layer) {
  const closers = {
    tour: () => endTour(),
    viewer: () => layerRoot('viewer').close(),
    point: () => closePointModal('Ponto cancelado.'),
    where: closeWhere,
    voiceMenu: () => closeVoiceMenu({ restoreFocus: false }),
    dest: cancelVoice,
    checklist: closeChecklistModal,
    config: closeConfigPanel,
    history: hideHistoryPanel,
    data: () => applyDataPanelOpen(false),
    main: isShown(el.camWindow) ? closeCamWindow : null,
    gate: null,
    stage: null,
  };
  return layer in closers ? closers[layer] : () => closeSheets();
}

function scrollLayer(layer, dir) {
  const root = layerRoot(layer);
  if (!root) return null;
  const box = [root, ...root.querySelectorAll('*')].find((node) => node.scrollHeight > node.clientHeight + 8
    && /auto|scroll/.test(getComputedStyle(node).overflowY));
  return box ? () => box.scrollBy({ top: dir * box.clientHeight * 0.75, behavior: 'smooth' }) : null;
}

function syncSoundInputs() {
  const percent = Math.round(state.settings.volume * 100);
  el.volumeRange.value = String(percent);
  el.volumeValue.textContent = `${percent}%`;
  el.soundCheck.checked = state.settings.sound;
  saveSettingsLocal(state.settings);
}

function changeVolume(step) {
  state.settings.volume = clamp(Math.round((state.settings.volume + step) * 10) / 10, 0, 1);
  syncSoundInputs();
  showToast(`Volume ${Math.round(state.settings.volume * 100)}%`);
  if (state.settings.volume > 0) audio.chime('reminder', state.settings.volume);
}

function setSound(on) {
  state.settings.sound = on;
  syncSoundInputs();
  showToast(on ? 'Sons de alerta ligados' : 'Sons de alerta desligados');
}

function stepLook(phrase) {
  const next = (list, current, dir = 1) => list[(Math.max(0, list.indexOf(current)) + dir + list.length) % list.length];
  if (phrase === 'proximo velocimetro') {
    tap('[data-look-tab="gauges"]')?.();
    selectGaugeStyle(next(Object.keys(GAUGE_STYLES), state.settings.gaugeStyle));
  } else if (phrase === 'proxima fonte') {
    state.settings.speedFont = next(SPEED_FONT_IDS, state.settings.speedFont);
    applySpeedFont(state.settings.speedFont);
    saveSettingsLocal(state.settings);
  } else {
    tap('[data-look-tab="scenarios"]')?.();
    const buttons = [...document.querySelectorAll('[data-scenario-choice]')];
    const current = buttons.find((button) => button.getAttribute('aria-pressed') === 'true');
    if (buttons.length) selectScenario(next(buttons, current, phrase.startsWith('proximo') ? 1 : -1).dataset.scenarioChoice);
  }
}

function startVoiceVideo() {
  if (isTransmitting()) {
    showToast('Já está transmitindo. Para encerrar, diga PARAR VÍDEO.', 3600);
    return null;
  }
  return voiceToggleVideo();
}

// Chave = id em voice-words.js. Recebe a tela da frente e a frase; devolve a ação,
// um texto explicando por que não dá, ou null quando o comando não vale ali.
const VOICE_ACTIONS = {
  photo: () => () => takePhotos(),
  where: (layer) => (layer === 'gate' || layer === 'point' ? null : () => {
    closeVoiceMenu({ restoreFocus: false });
    return showWhere();
  }),
  close: (layer) => closeLayer(layer),
  cancel: (layer, phrase) => {
    if (layer === 'point') return phrase === 'cancelar' ? closeLayer(layer) : null;
    if (layer === 'gate') return null;
    if (phrase === 'desfazer' && !UNDO_LAYERS.has(layer)) return null;
    const target = phrase === 'desfazer' ? undoTarget() : cancelTarget(layer);
    if (target) return () => askVoice({ ...target, cancelIsYes: true });
    if (phrase === 'cancelar' && layer !== 'main') return closeLayer(layer);
    return (phrase === 'cancelar' && onTrip(layer, askVoiceEndConfirm)) || 'Não há nada para cancelar';
  },
  confirm: (layer) => {
    if (layer === 'gate') return tap('#welcomeRoot .welcome-go');
    const main = { point: 'save', dest: 'locate', startSheet: 'start', config: 'save', destinoInfoSheet: 'destHelp', checklist: 'ready' }[layer];
    return main ? VOICE_ACTIONS[main](layer, main === 'destHelp' ? 'entendi' : '') : null;
  },
  back: (layer) => {
    if (layer === 'tour') return tap('#tourRoot .tour-prev') || closeLayer(layer);
    if (layer === 'history') return () => el.historyBackBtn.click();
    if (layer === 'destinoInfoSheet') return () => openSheet('startSheet');
    return closeLayer(layer);
  },
  scroll: (layer, phrase) => scrollLayer(layer, phrase === 'descer' ? 1 : -1),
  expand: (layer) => (layer === 'gate' || layer === 'point' || layer === 'dest' ? null : () => {
    closeVoiceMenu({ restoreFocus: false });
    if (!state.focusMode) el.fullscreenBtn.click();
  }),
  reduce: () => (state.focusMode ? exitFocusMode : null),
  volume: (layer, phrase) => () => changeVolume(phrase.startsWith('aumentar') ? 0.2 : -0.2),
  sound: (layer, phrase) => () => setSound(phrase.startsWith('ligar')),

  options: (layer) => (['gate', 'point', 'dest', 'stage', 'menuSheet'].includes(layer) ? null
    : openFromVoice(() => $id('menuFab').click())),
  settings: (layer) => openIdle(layer, () => { if (!isShown(el.configPanel)) el.settingsBtn.click(); }),
  trips: (layer) => openIdle(layer, () => el.historyBtn.click()),
  look: (layer) => openIdle(layer, () => el.appearanceBtn.click()),
  speakSpeed: (layer) => (layer === 'main' ? () => el.speakNumBtn.click() : null),
  training: (layer) => (layer === 'main' || layer === 'menuSheet' ? openFromVoice(openVoiceTraining) : null),

  home: (layer) => menuItem(layer, 'homeBtn'),
  data: (layer) => menuItem(layer, 'dataPanelBtn'),
  about: (layer) => menuItem(layer, 'aboutBtn'),
  signal: (layer) => fromMenu(layer, 'gpsStatusBtn'),
  internet: (layer) => fromMenu(layer, 'syncPill'),
  help: (layer) => fromMenu(layer, 'tourBtn'),
  brightness: (layer) => fromMenu(layer, 'brightnessToggle'),
  version: (layer) => (layer === 'aboutSheet' || layer === 'menuSheet' ? () => openHistory() : null),

  newTrip: (layer) => (layer === 'main' && !state.activeTrip ? openFromVoice(startVoiceTrip) : null),
  skipDest: (layer) => (!state.activeTrip && (layer === 'dest' || layer === 'startSheet') ? startSkipDestTrip : null),
  dictate: (layer) => (layer === 'startSheet' ? () => startDestVoice() : null),
  retry: (layer) => {
    if (layer === 'point') return retryPoint;
    if (layer === 'where') return showWhere;
    if (layer === 'dest') return tap('#destVoiceRetryBtn');
    return layer === 'geoSheet' ? tap('#geoRetryBtn') : null;
  },
  locate: (layer) => (layer === 'dest' ? tap('#destVoiceConfirmBtn') : null),
  pick: (layer, phrase) => {
    const list = { dest: '#destVoiceResults .dest-voice-result', startSheet: '#destResults .search-result' }[layer];
    const button = list && [...document.querySelectorAll(list)][['primeiro', 'segundo', 'terceiro'].indexOf(phrase)];
    return isShown(button) ? () => button.click() : null;
  },
  clear: (layer) => (layer === 'startSheet' ? tap('#destClearBtn') : null),
  destHelp: (layer, phrase) => {
    if (phrase === 'entendi') return layer === 'destinoInfoSheet' ? () => openSheet('startSheet') : null;
    return layer === 'startSheet' ? () => openSheet('destinoInfoSheet') : null;
  },
  start: (layer) => {
    if (layer === 'gate') return tap('#welcomeRoot .welcome-go');
    return layer === 'startSheet' ? tap('#startTripBtn') || 'Diga DESTINO ou SEM DESTINO' : null;
  },
  startVideo: (layer) => (layer === 'startSheet' ? tap('#startVideoBtn') || 'Diga DESTINO ou SEM DESTINO' : null),
  ready: (layer) => (layer === 'checklist' ? tap('#checklistDoneBtn') : null),

  pause: (layer) => {
    if (layer === 'stage') return tap('#stagePauseBtn');
    return state.activeTrip?.status === 'active' ? onTrip(layer, voicePauseAction) : null;
  },
  resume: (layer) => {
    if (!state.activeTrip) return ['main', 'menuSheet', 'summarySheet'].includes(layer) ? reopenLastTrip : null;
    return state.activeTrip.status === 'paused' ? onTrip(layer, voicePauseAction) : null;
  },
  mark: (layer) => onTrip(layer, enterVoicePointMode),
  finish: (layer) => onTrip(layer, askVoiceEndConfirm),
  newStage: (layer) => (layer === 'stage' ? tap('#stageNewBtn') : null),
  live: (layer) => onTrip(layer, startVoiceVideo),
  stopLive: (layer) => (isTransmitting() ? onTrip(layer, () => stopWhipBroadcast('comando de voz')) : null),
  camera: (layer, phrase) => {
    const open = isShown(el.camWindow);
    if (phrase === 'fechar camera') return open ? closeCamWindow : null;
    if (phrase === 'virar camera') return open ? () => el.camFlipBtn.click() : null;
    return open ? null : onTrip(layer, () => { exitFocusMode(); openCamWindow(); });
  },
  controls: (layer) => onTrip(layer, () => { exitFocusMode(); openTripSheet(); }),

  lastTrip: (layer) => (layer === 'history' ? tap('.trip-card', el.historyBody) : null),
  details: (layer) => {
    if (layer === 'summarySheet') return tap('#summaryOpenDetailBtn');
    return layer === 'tripSheet' ? tap('#openDetailFromSheetBtn') : null;
  },
  tripGallery: (layer) => {
    if (layer === 'viewer') return tap('[data-viewer-trip]', layerRoot(layer));
    return layer === 'history' ? tap('[data-gallery="trip"]', el.historyBody) : null;
  },
  photoGallery: (layer) => (layer === 'history' ? tap('[data-gallery="photos"]', el.historyBody) : null),
  lastPhoto: (layer) => (layer === 'history' && state.historyView === 'photos' ? tap('[data-photo-open]', el.historyBody) : null),
  wholeTrip: (layer) => (layer === 'history' ? tap('[data-action="map-reset"]', el.historyBody) : null),
  csv: (layer) => exportAction(layer, '#summaryExportCsvBtn', 'export-csv'),
  txt: (layer) => exportAction(layer, '#summaryExportTxtBtn', 'export-txt'),
  share: (layer) => {
    if (layer === 'tripSheet') return tap('[data-share-action="create"]', el.shareBox);
    return layer === 'history' ? tap('[data-action="create-share"]', el.historyBody) : null;
  },
  copy: (layer) => {
    if (layer === 'tripSheet') return tap('[data-share-action="copy"]', el.shareBox);
    if (layer === 'data') return tap('#copyRecordBtn');
    return layer === 'history' ? tap('[data-action="copy-share"]', el.historyBody) : null;
  },
  download: (layer) => (layer === 'viewer' ? tap('[data-photo-save]', layerRoot(layer)) : null),
  refresh: (layer) => (layer === 'history' ? () => el.historyRefreshBtn.click() : null),
  send: (layer) => (layer === 'syncSheet' ? tap('#syncRetryBtn') : null),

  nextLook: (layer, phrase) => (layer === 'appearanceSheet' ? () => stepLook(phrase) : null),
  save: (layer) => {
    if (layer === 'point') return savePoint;
    return layer === 'config' ? () => el.saveSettingsBtn.click() : null;
  },
  testSound: (layer) => (layer === 'config' ? () => el.testVoiceBtn.click() : null),
  addRow: (layer, phrase) => (layer === 'config'
    ? () => (phrase === 'adicionar item' ? el.addChecklistBtn : el.addReminderBtn).click() : null),
  tourStep: (layer, phrase) => (layer === 'tour' ? tap(phrase === 'pular' ? '#tourRoot .tour-skip' : '#tourRoot .tour-next') : null),
};

// Telas que o app só oferece sem trajeto em andamento.
function openIdle(layer, open) {
  if (layer !== 'main' && layer !== 'menuSheet') return null;
  return state.activeTrip ? 'Disponível depois de encerrar o trajeto' : openFromVoice(open);
}

function exportAction(layer, summarySelector, action) {
  if (layer === 'summarySheet') return tap(summarySelector);
  return layer === 'history' ? tap(`[data-action="${action}"]`, el.historyBody) : null;
}

const VOICE_PHRASES = new Map();
for (const { id, words } of VOICE_COMMANDS) {
  if (!id) continue;
  for (const word of words) {
    const phrase = normalizeVoiceText(word);
    VOICE_PHRASES.set(phrase, [...(VOICE_PHRASES.get(phrase) || []), id]);
  }
}

// A fala inteira precisa ser o comando: "essa foto ficou boa" é conversa. Devolve true se a fala foi tratada.
function runVoiceCommand(phrase) {
  const layer = voiceLayer();
  for (const id of VOICE_PHRASES.get(phrase) || []) {
    const action = VOICE_ACTIONS[id](layer, phrase);
    if (!action) continue;
    if (typeof action === 'string') {
      showToast(action, 3200);
      voiceSay(action);
    } else {
      vibrate(15);
      Promise.resolve(action()).catch(() => showToast('Não consegui concluir', 3600, 'alert'));
    }
    return true;
  }
  return VOICE_PHRASES.has(phrase) && layer !== 'voiceMenu';
}

function handleVoiceFinalText(raw) {
  // "foto foto": quem não viu resposta repete a palavra.
  const norm = normalizeVoiceText(raw).replace(/^(.+?)(?: \1)+$/, '$1');
  if (!norm) return;
  if (voiceAsk) {
    hearVoiceAsk(norm);
    return;
  }
  if (pointDraft && voiceCmd.mode === 'point') {
    hearPoint(raw);
    return;
  }
  if (pointDraft && VOICE_PHRASES.has(norm)) restartPointTimers();
  if (runVoiceCommand(norm) || pointDraft || voiceCommandsBlocked()) return;
  const trip = state.activeTrip;
  if (!trip || trip.status === 'finished') {
    closeVoiceMenu({ restoreFocus: false });
    return;
  }
  if (voiceCmd.mode === 'menu') {
    handleVoiceMenuCommand(norm).catch(() => {});
    return;
  }
  const rest = norm.match(/^menu\b(.*)$/);
  if (!rest) return;
  openVoiceMenu({ announce: false });
  const option = rest[1].trim();
  if (option) handleVoiceMenuCommand(option).catch(() => {});
  else voiceSay('Menu aberto.');
}

/* ---------- Comando FOTO: traseira e frontal, sem parar o velocímetro ---------- */

const PHOTO_FIX_MAX_AGE_MS = 30000;
const PHOTO_LABEL = { environment: 'Traseira', user: 'Frontal' };
let photoBusy = false;
let photoFxTimer = null;
let photoFxUrls = [];

function recentFix() {
  const { lastSeenFix, lastSeenAt } = state.speed;
  return lastSeenFix && Date.now() - lastSeenAt <= PHOTO_FIX_MAX_AGE_MS ? lastSeenFix : null;
}

function releasePhotoFx() {
  photoFxUrls.forEach((url) => URL.revokeObjectURL(url));
  photoFxUrls = [];
}

function startPhotoFx() {
  clearTimeout(photoFxTimer);
  releasePhotoFx();
  el.photoFx.querySelectorAll('.photo-slot').forEach((slot) => {
    slot.classList.remove('is-done', 'is-failed');
    slot.querySelector('img').removeAttribute('src');
  });
  el.photoStatus.textContent = 'Tirando foto…';
  el.photoFx.classList.add('is-on');
}

// Só opacidade e transformação: a animação roda na placa de vídeo e não atrasa a leitura do GPS.
function showPhotoShot(facing, thumb) {
  const slot = el.photoFx.querySelector(`[data-facing="${facing}"]`);
  const url = URL.createObjectURL(thumb);
  photoFxUrls.push(url);
  slot.querySelector('img').src = url;
  slot.classList.add('is-done');
  el.photoFlash.animate([{ opacity: 0.35 }, { opacity: 0 }], { duration: 320, easing: 'ease-out' });
  vibrate(25);
}

function endPhotoFx(text) {
  el.photoStatus.textContent = text;
  photoFxTimer = setTimeout(() => {
    el.photoFx.classList.remove('is-on');
    photoFxTimer = setTimeout(releasePhotoFx, 400);
  }, 2600);
}

async function takePhotos() {
  if (photoBusy) return;
  photoBusy = true;
  const shotId = uuid();
  const trip = state.activeTrip;
  // Ponto sendo descrito: as fotos ficam ligadas a ele, no lugar dele.
  const point = pointDraft;
  const spot = point || recentFix();
  const kmh = Math.round(state.speed.smoothed);
  let saved = 0;
  let located = false;
  let failure = null;
  startPhotoFx();

  const shoot = async (facing, capture) => {
    try {
      const shot = await capture();
      const fix = spot || recentFix();
      const photo = {
        id: uuid(), shotId, t: Date.now(), facing, ...shot,
        lat: fix?.lat ?? null, lon: fix?.lon ?? null, acc: fix?.acc ?? null, kmh,
        tripId: trip?.id ?? null, tripName: trip?.name ?? null, markId: point?.id ?? null,
      };
      await addPhoto(photo);
      saved += 1;
      located ||= Boolean(fix);
      showPhotoShot(facing, shot.thumb);
      if (trip && state.activeTrip === trip) {
        recordEvent(trip, 'photo', { photoId: photo.id, facing, lat: photo.lat, lon: photo.lon });
      }
    } catch (err) {
      failure = err;
      el.photoFx.querySelector(`[data-facing="${facing}"]`).classList.add('is-failed');
    }
  };

  const previewOpen = Boolean(state.camStream) && !isTransmitting();
  const first = state.camStream ? state.camFacing : 'environment';
  const second = first === 'environment' ? 'user' : 'environment';
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Câmera indisponível');
    if (state.camStream) await shoot(first, () => grabFrame(state.camStream));
    else await shoot(first, () => capturePhoto(first));

    if (isTransmitting() && state.camStream) {
      // No ar: usa a troca de câmera da transmissão, que não derruba a conexão, e volta para a câmera de antes.
      await shoot(second, async () => {
        await swapBroadcastTrack(second, { quiet: true });
        if (state.camFacing !== second) throw new Error('A transmissão está usando a câmera');
        return grabFrame(state.camStream, SETTLE_MS);
      });
      if (state.camFacing === second) await swapBroadcastTrack(first, { quiet: true });
    } else {
      if (previewOpen) stopCamera();
      await shoot(second, () => capturePhoto(second));
      if (previewOpen && !el.camWindow.classList.contains('hidden')) await startCamera();
    }
  } catch (err) {
    failure = err;
  } finally {
    photoBusy = false;
  }

  if (saved) {
    // Pede ao navegador para não apagar as fotos quando o celular ficar sem espaço.
    navigator.storage?.persist?.().catch(() => {});
    const text = `${saved === 1 ? '1 foto salva' : `${saved} fotos salvas`}${located ? '' : ' · sem GPS'}`;
    endPhotoFx(text);
    setLastAction('Apagar a última foto?', () => removeShot(shotId));
    if (point && pointDraft === point) {
      point.shots += saved;
      restartPointTimers();
      askPoint();
    } else {
      voiceSay(located ? 'Foto salva.' : 'Foto salva sem localização.', { interrupt: false });
    }
    if (trip && state.activeTrip === trip) flushBuffer(trip).then(() => requestSync(false));
  } else {
    const text = failure?.name === 'NotAllowedError' ? 'Permita a câmera para tirar fotos' : 'Não consegui tirar a foto';
    endPhotoFx(text);
    voiceSay(text, { interrupt: false });
  }
}

async function removeShot(shotId) {
  const photos = (await getAllPhotos()).filter((photo) => photo.shotId === shotId);
  for (const photo of photos) await deletePhoto(photo.id);
  showToast(photos.length === 1 ? 'Foto apagada' : 'Fotos apagadas');
  voiceSay('Foto apagada.');
}

function setDestVoiceStatus(text = '', { spinner = false } = {}) {
  if (!el.destVoiceStatus) return;
  el.destVoiceStatus.replaceChildren();
  if (!text) {
    el.destVoiceStatus.classList.add('hidden');
    return;
  }
  if (spinner) {
    const spin = document.createElement('span');
    spin.className = 'dest-voice-spinner';
    spin.setAttribute('aria-hidden', 'true');
    el.destVoiceStatus.appendChild(spin);
  }
  const span = document.createElement('span');
  span.textContent = text;
  el.destVoiceStatus.appendChild(span);
  el.destVoiceStatus.classList.remove('hidden');
}

function selectDestination(r) {
  state.selectedDestination = r;
  el.destInput.value = r.name || r.displayName || '';
  el.destSelected.innerHTML = '';
  const strong = document.createElement('strong');
  strong.textContent = r.name || r.displayName;
  const span = document.createElement('span');
  span.textContent = ` — ${r.displayName || ''}`;
  el.destSelected.append(strong, span);
  el.destSelected.classList.remove('hidden');
  el.destClearBtn.classList.remove('hidden');
  el.destResults.classList.add('hidden');
  updateStartActions();
}

function openDestVoiceModal(text) {
  const q = text.trim();
  if (!q || !el.destVoiceModal) return;
  destVoice.query = q;
  destVoice.seq += 1;
  if (destVoice.timer) clearTimeout(destVoice.timer);
  el.destVoiceModal.classList.remove('hidden');
  document.body.classList.add('voice-modal-open');
  el.destVoiceTitle.textContent = 'Você disse';
  el.destVoiceText.textContent = q;
  el.destVoiceResults.replaceChildren();
  el.destVoiceResults.classList.add('hidden');
  el.destVoiceConfirmBtn.classList.remove('hidden');
  el.destVoiceConfirmBtn.disabled = false;
  el.destVoiceRetryBtn.disabled = false;
  el.destVoiceRetryBtn.textContent = 'Falar de novo';
  setDestVoiceStatus('');
  setTimeout(() => { try { el.destVoiceConfirmBtn?.focus({ preventScroll: true }); } catch { /* ignore */ } }, 60);
  destVoice.timer = setTimeout(() => {
    destVoice.timer = null;
    locateDestVoice();
  }, 1200);
}

function showDestVoiceError(msg) {
  el.destVoiceTitle.textContent = 'Não encontrei o lugar';
  setDestVoiceStatus(msg);
  el.destVoiceConfirmBtn.classList.add('hidden');
  el.destVoiceRetryBtn.disabled = false;
  el.destVoiceRetryBtn.textContent = 'Falar de novo';
}

async function locateDestVoice() {
  if (destVoice.timer) {
    clearTimeout(destVoice.timer);
    destVoice.timer = null;
  }
  if (!el.destVoiceModal || el.destVoiceModal.classList.contains('hidden')) return;
  const q = (destVoice.query || '').trim();
  if (!q) return;
  const seq = ++destVoice.seq;
  el.destVoiceTitle.textContent = 'Localizando';
  el.destVoiceConfirmBtn.classList.add('hidden');
  el.destVoiceRetryBtn.disabled = true;
  el.destVoiceResults.replaceChildren();
  el.destVoiceResults.classList.add('hidden');
  setDestVoiceStatus(`Localizando “${q}”…`, { spinner: true });
  if (!navigator.onLine) {
    if (seq !== destVoice.seq) return;
    showDestVoiceError('Sem internet no momento. Confira a conexão ou digite o destino.');
    return;
  }
  try {
    const results = await searchPlaces(q);
    if (seq !== destVoice.seq || el.destVoiceModal.classList.contains('hidden')) return;
    renderDestVoiceResults(results);
  } catch {
    if (seq !== destVoice.seq || el.destVoiceModal.classList.contains('hidden')) return;
    showDestVoiceError('A busca falhou agora. Tente de novo ou digite o destino.');
  }
}

function renderDestVoiceResults(results) {
  el.destVoiceRetryBtn.disabled = false;
  el.destVoiceRetryBtn.textContent = 'Falar de novo';
  el.destVoiceResults.replaceChildren();
  if (!results.length) {
    el.destVoiceTitle.textContent = 'Nada encontrado';
    setDestVoiceStatus(`Não encontrei “${destVoice.query}”. Tente falar de novo ou digite o destino.`);
    return;
  }
  el.destVoiceTitle.textContent = 'Escolha o destino';
  setDestVoiceStatus(`${results.length} ${results.length === 1 ? 'local encontrado' : 'locais encontrados'}. Diga PRIMEIRO, SEGUNDO ou TERCEIRO.`);
  results.forEach((r) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'dest-voice-result';
    const b = document.createElement('b');
    b.textContent = r.name || r.displayName;
    const small = document.createElement('small');
    small.textContent = r.displayName || '';
    btn.append(b, small);
    btn.addEventListener('click', () => {
      // Destino escolhido: inicia o trajeto automaticamente, sem outra tela.
      selectDestination(r);
      closeDestVoiceModal({ restoreFocus: false });
      startTrip({ withVideo: false, noDest: false });
    });
    el.destVoiceResults.appendChild(btn);
  });
  el.destVoiceResults.classList.remove('hidden');
}

function resetDestSearch() {
  stopDestVoice(true);
  closeDestVoiceModal({ restoreFocus: false });
  updateStartActions();
  state.destResults = [];
  state.selectedDestination = null;
  el.destResults.innerHTML = '';
  el.destResults.classList.add('hidden');
  el.destSelected.innerHTML = '';
  el.destSelected.classList.add('hidden');
  el.destClearBtn.classList.add('hidden');
  el.destInput.value = '';
}

// Os botões INICIAR só aparecem depois de ter destino (escolhido ou digitado). SEM DESTINO fica sempre visível.
function updateStartActions() {
  if (!el.startSheet) return;
  const hasDest = Boolean(state.selectedDestination || el.destInput.value.trim());
  el.startSheet.classList.toggle('awaiting-dest', !hasDest);
}

function openStartSheet({ voice = false } = {}) {
  if (state.activeTrip) {
    openTripSheet();
    return;
  }
  el.tripNameInput.value = autoTripName();
  resetDestSearch();
  el.liveCheck.checked = state.settings.liveDefault;
  el.startError.classList.add('hidden');
  el.startError.textContent = '';
  openSheet('startSheet');
  updateStartActions();
  if (voice) return;
  setTimeout(() => { try { el.destInput.focus({ preventScroll: true }); } catch { /* ignore */ } }, 120);
}

// Comando de voz e internet: o destino por voz só funciona com os dois.
function voiceTripProblem() {
  if (!(window.SpeechRecognition || window.webkitSpeechRecognition)) {
    return 'Este navegador não tem comando de voz. Digite o destino.';
  }
  if (!navigator.onLine) return 'Sem internet, não dá para buscar o destino por voz. Digite o destino.';
  return '';
}

function destVoiceModalOpen() {
  return Boolean(el.destVoiceModal) && !el.destVoiceModal.classList.contains('hidden');
}

// Tela "aguardando o usuário falar": mostra o microfone e espera a fala.
function openListeningModal() {
  if (!el.destVoiceModal) return;
  destVoice.query = '';
  destVoice.seq += 1;
  if (destVoice.timer) {
    clearTimeout(destVoice.timer);
    destVoice.timer = null;
  }
  el.destVoiceModal.classList.remove('hidden');
  document.body.classList.add('voice-modal-open');
  el.destVoiceTitle.textContent = 'DIGA SEU DESTINO';
  el.destVoiceText.textContent = 'Fale o destino';
  el.destVoiceResults.replaceChildren();
  el.destVoiceResults.classList.add('hidden');
  el.destVoiceConfirmBtn.classList.add('hidden');
  el.destVoiceRetryBtn.disabled = true;
  el.destVoiceRetryBtn.textContent = 'Falar de novo';
  setDestVoiceStatus('Aguardando você falar…');
}

// Cancelar o ditado: só fecha a tela e volta ao velocímetro.
function cancelVoice() {
  stopDestVoice(true);
  closeDestVoiceModal({ restoreFocus: false });
}

function startSkipDestTrip() {
  stopDestVoice(true);
  closeDestVoiceModal({ restoreFocus: false });
  if (!state.focusMode) toggleFullscreen();
  startTrip({ withVideo: state.settings.skipVideoAuto, noDest: true });
}

// Fala a pergunta e só então abre o microfone (para o app não ouvir a própria voz).
function speakThenListen(text) {
  let started = false;
  const go = () => {
    if (started) return;
    started = true;
    startDestVoice();
  };
  muteMicFor(text.length * 90 + 600);
  audio.speak(text, { volume: 1, interrupt: true, onend: go });
  // Guarda: se a fala não terminar (sem voz no aparelho), o microfone abre mesmo assim.
  setTimeout(go, text.length * 110 + 1500);
}

// Toque no número: sem trajeto, abre a escuta do destino. Sem voz ou internet, abre o trajeto digitado.
function startVoiceTrip() {
  audio.unlock();
  if (state.activeTrip) {
    openTripSheet();
    return;
  }
  const problem = voiceTripProblem();
  if (problem) {
    openStartSheet();
    showToast(problem, 4200);
    return;
  }
  // Prepara os campos do trajeto (nome, compartilhamento) para a tela de início que vem depois do destino.
  el.tripNameInput.value = autoTripName();
  resetDestSearch();
  el.liveCheck.checked = state.settings.liveDefault;
  el.startError.classList.add('hidden');
  el.startError.textContent = '';
  speakThenListen('DIGA SEU DESTINO');
}

function renderDestResults(results) {
  el.destResults.innerHTML = '';
  if (!results.length) {
    el.destResults.classList.add('hidden');
    return;
  }
  results.forEach((r, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'search-result';
    const b = document.createElement('b');
    b.textContent = r.name || r.displayName;
    const small = document.createElement('small');
    small.textContent = r.displayName || '';
    btn.append(b, small);
    btn.addEventListener('click', () => selectDestination(r));
    el.destResults.appendChild(btn);
  });
  el.destResults.classList.remove('hidden');
}

const runDestSearch = debounce(async () => {
  const q = el.destInput.value.trim();
  state.selectedDestination = null;
  el.destSelected.classList.add('hidden');
  el.destClearBtn.classList.toggle('hidden', !q);
  if (q.length < 2) {
    state.destResults = [];
    el.destResults.classList.add('hidden');
    return;
  }
  if (!navigator.onLine) {
    renderDestResults([]);
    return;
  }
  const seq = ++state.searchSeq;
  try {
    const results = await searchPlaces(q);
    if (seq !== state.searchSeq) return;
    state.destResults = results;
    renderDestResults(results);
  } catch {
    if (seq !== state.searchSeq) return;
    state.destResults = [];
    renderDestResults([]);
  }
}, 420);

function openTripSheet() {
  if (!state.activeTrip) {
    openStartSheet();
    return;
  }
  renderTripSheet();
  openSheet('tripSheet');
}

function shareControlsHtml(trip, compact = false) {
  if (shareIsActive(trip)) {
    const url = shareUrl(trip.shareToken);
    const exp = trip.shareExpiresAt ? `Válido até ${fmtDateTime(trip.shareExpiresAt)}` : 'Sem expiração';
    return `
      <div class="field-hint">${escapeHtml(exp)}</div>
      <div class="share-row">
        <input type="text" readonly value="${escapeHtml(url)}" aria-label="Link ao vivo" ${compact ? 'id="detailShareInput"' : 'id="sheetShareInput"'}>
        <button class="mini-btn" type="button" data-share-action="copy">Copiar</button>
        <a class="mini-btn" href="${escapeHtml(url)}" target="_blank" rel="noopener">Abrir</a>
        <button class="mini-btn danger" type="button" data-share-action="revoke">Cancelar link</button>
      </div>`;
  }
  return `
    <div class="field-hint">${trip.wantShare ? 'Link será criado assim que houver internet.' : 'Crie um link secreto para acompanhar velocidade, cidade, progresso e replay.'}</div>
    <div class="share-row">
      <select id="${compact ? 'detailShareHours' : 'sheetShareHours'}" class="mini-btn" aria-label="Duração do link">
        <option value="24">24 h</option>
        <option value="72" selected>72 h</option>
        <option value="168">7 dias</option>
        <option value="720">30 dias</option>
      </select>
      <button class="mini-btn" type="button" data-share-action="create">Gerar link ao vivo</button>
    </div>`;
}

function renderShareBox() {
  const trip = state.activeTrip;
  if (!trip) {
    el.shareBox.innerHTML = '';
    return;
  }
  el.shareBox.innerHTML = shareControlsHtml(trip, false);
}

function renderTripSheet() {
  const trip = state.activeTrip;
  if (!trip) return;
  el.tripSheetTitle.textContent = trip.name;
  el.tripSheetKicker.textContent = trip.status === 'paused' ? 'TRAJETO PAUSADO' : 'TRAJETO ATIVO';
  el.pauseBtn.textContent = trip.status === 'paused' ? 'RETOMAR' : 'PAUSAR';
  refreshTripSheetLive();
  renderShareBox();
}

function progressText(trip) {
  if (!trip.destinationName) return { label: 'Sem destino definido', hasProgress: false };
  if (Number.isFinite(trip.progressFrac)) {
    const pct = Math.round(clamp(trip.progressFrac, 0, 1) * 100);
    const approx = trip.progressStraight ? ' · linha reta (aprox.)' : '';
    return { label: `${trip.destinationName}${approx}`, hasProgress: true, pct };
  }
  return { label: `${trip.destinationName} · progresso após calcular rota`, hasProgress: false };
}

function progressHtml(trip) {
  if (!trip.destinationName) {
    return '<div class="field-hint">Nenhum destino definido para este trajeto. A viagem segue registrando normalmente.</div>';
  }
  if (!Number.isFinite(trip.progressFrac)) {
    return `<div class="row"><span>Destino</span><b>${escapeHtml(trip.destinationName)}</b></div>
      <div class="field-hint">O progresso aparece quando houver rota calculada ou posição inicial e destino com coordenadas.</div>`;
  }
  const pct = Math.round(clamp(trip.progressFrac, 0, 1) * 100);
  const remaining = fmtDistance(trip.remainingM || 0);
  const eta = Number.isFinite(trip.etaS) ? fmtEta(trip.etaS) : '—';
  const approx = trip.progressStraight ? ' (linha reta)' : '';
  return `
    <div class="row"><span>Destino</span><b>${escapeHtml(trip.destinationName)}</b></div>
    <div class="row"><span>Progresso${approx}</span><b>${pct}%</b></div>
    <div class="progress-track"><div class="progress-bar" style="width:${pct}%"></div></div>
    <div class="row"><span>Restam ${remaining}</span><span>Chegada em ~${eta}</span></div>`;
}

function reminderRowsHtml(trip) {
  const cfg = trip.settings || {};
  const elapsedMin = tripElapsed(trip) / 60000;
  const fired = trip.firedReminders || {};
  const rows = [];
  for (const item of cfg.checklist || []) {
    rows.push(`<div><span class="done">✓</span> ${escapeHtml(item.label)} <span class="field-hint">(falado no início)</span></div>`);
  }
  for (const r of cfg.reminders || []) {
    const count = fired[r.id] || 0;
    const repeat = Number(r.repeatMin) > 0;
    let status = '';
    if (!repeat && count > 0) {
      status = '<span class="done">concluído</span>';
    } else {
      const nextAt = r.afterMin + (repeat ? count * r.repeatMin : 0);
      const left = Math.max(0, nextAt - elapsedMin);
      status = nextAt <= elapsedMin ? '<span class="pending">agora</span>' : `<span class="pending">em ${Math.ceil(left)} min</span>`;
    }
    rows.push(`<div>${escapeHtml(r.label)} · ${status}</div>`);
  }
  if (!rows.length) return '<div class="field-hint">Sem checklist ou lembretes para esta viagem.</div>';
  return rows.join('');
}

function refreshTripSheetLive() {
  const trip = state.activeTrip;
  if (!trip) return;
  if (activeSheetId === 'tripSheet') {
    const elapsed = tripElapsed(trip);
    const avg = tripAvg(trip);
    const city = cityLabel(trip.currentCity || state.currentCity);
    const s = stopsSummary(trip);
    let stateLine = 'Gravando pontos e salvando em TXT.';
    if (trip.status === 'paused' || trip.stageState === 'paused') stateLine = 'Pausado — retome para continuar a gravação.';
    else if (trip.stageState === 'briefStop') stateLine = 'Parado — aguardando os 30 s de tolerância.';
    else if (trip.stageState === 'awaitingDecision') stateLine = 'Parado há mais de 30 s — escolha nova etapa, pausar ou encerrar.';
    else if (trip.stageState === 'awaitingMovement') stateLine = 'Aguardando o carro andar para abrir a próxima etapa.';
    el.sheetTripStatus.innerHTML = `
      <div class="big">${fmtDuration(elapsed)}</div>
      <div>${fmtDistance(trip.distanceM || 0)} · média ${fmt1(avg)} km/h · máx ${fmt1(trip.maxSpeedKmh || 0)} km/h</div>
      <div>Etapas: <b>${(trip.stages || []).length}</b> · paradas: <b>${s.count}</b> · parado: <b>${fmtDuration(s.stoppedMs)}</b></div>
      <div>${city ? `Localidade: <b>${escapeHtml(city)}</b>` : 'Localidade: aguardando internet'}</div>
      <div>${stateLine}</div>`;
    el.sheetProgress.innerHTML = progressHtml(trip);
    el.sheetReminders.innerHTML = reminderRowsHtml(trip);
  }
}

/* ---------- Ações de compartilhamento ---------- */

async function copyText(text) {
  if (!text) return false;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
    return ok;
  }
}

async function ensureShareIfNeeded(trip) {
  if (!trip || !trip.wantShare || !navigator.onLine) return;
  if (shareIsActive(trip) || trip._shareBusy) return;
  trip._shareBusy = true;
  try {
    await pushTripRemote(trip);
    const { share } = await createShare(trip.id, 72);
    trip.shareToken = share.token;
    trip.shareExpiresAt = share.expiresAt;
    await putTrip(stripRuntime(trip));
    if (state.activeTrip?.id === trip.id) {
      state.activeTrip.shareToken = share.token;
      state.activeTrip.shareExpiresAt = share.expiresAt;
      if (activeSheetId === 'tripSheet') renderShareBox();
    }
    if (state.detailData?.trip.id === trip.id) {
      state.detailData.trip.shareToken = share.token;
      state.detailData.trip.shareExpiresAt = share.expiresAt;
      if (state.historyView === 'detail') {
        renderHistoryDetail(state.detailData);
        initDetailMap(state.detailData);
      }
    }
    showToast('Link ao vivo criado');
  } catch {
    /* sem internet ou servidor indisponível: tenta novamente depois */
  } finally {
    trip._shareBusy = false;
  }
}

async function createShareNow(trip, hours = 72) {
  if (!navigator.onLine) {
    showToast('Sem internet: o link ao vivo só é criado com conexão.');
    return;
  }
  try {
    if (!trip._remoteOnly) await pushTripRemote(trip);
    const { share } = await createShare(trip.id, hours);
    trip.shareToken = share.token;
    trip.shareExpiresAt = share.expiresAt;
    trip.wantShare = true;
    if (!trip._remoteOnly) {
      if (state.activeTrip?.id === trip.id) {
        state.activeTrip.shareToken = share.token;
        state.activeTrip.shareExpiresAt = share.expiresAt;
        state.activeTrip.wantShare = true;
        await putTrip(stripRuntime(state.activeTrip));
        if (activeSheetId === 'tripSheet') renderShareBox();
        if (navigator.onLine) pushLive(state.activeTrip, true);
      } else {
        const stored = await getTrip(trip.id);
        if (stored) {
          stored.shareToken = share.token;
          stored.shareExpiresAt = share.expiresAt;
          stored.wantShare = true;
          await putTrip(stored);
        }
      }
    }
    if (state.detailData?.trip.id === trip.id) {
      state.detailData.trip.shareToken = share.token;
      state.detailData.trip.shareExpiresAt = share.expiresAt;
      renderHistoryDetail(state.detailData);
      initDetailMap(state.detailData);
    }
    showToast('Link ao vivo criado');
  } catch (err) {
    showToast(err.network ? 'Sem internet: o link será criado quando a conexão voltar' : (err.message || 'Não consegui criar o link'));
  }
}

async function revokeShareNow(trip) {
  if (!navigator.onLine) {
    showToast('Sem internet: o link será cancelado quando a conexão voltar');
    return;
  }
  try {
    await revokeShare(trip.id);
    trip.shareToken = null;
    trip.shareExpiresAt = null;
    trip.wantShare = false;
    if (!trip._remoteOnly) {
      if (state.activeTrip?.id === trip.id) {
        state.activeTrip.shareToken = null;
        state.activeTrip.shareExpiresAt = null;
        state.activeTrip.wantShare = false;
        await putTrip(stripRuntime(state.activeTrip));
        if (activeSheetId === 'tripSheet') renderShareBox();
      } else {
        const stored = await getTrip(trip.id);
        if (stored) {
          stored.shareToken = null;
          stored.shareExpiresAt = null;
          stored.wantShare = false;
          await putTrip(stored);
        }
      }
    }
    if (state.detailData?.trip.id === trip.id) {
      state.detailData.trip.shareToken = null;
      state.detailData.trip.shareExpiresAt = null;
      state.detailData.trip.wantShare = false;
      renderHistoryDetail(state.detailData);
      initDetailMap(state.detailData);
    }
    showToast('Link ao vivo cancelado');
  } catch (err) {
    showToast(err.network ? 'Sem internet: o link será cancelado quando a conexão voltar' : (err.message || 'Não consegui cancelar o link'));
  }
}

async function handleShareAction(action, container, trip) {
  if (action === 'create') {
    const select = container.querySelector('select');
    await createShareNow(trip, Number(select?.value) || 72);
  } else if (action === 'copy') {
    const input = container.querySelector('input[readonly]');
    const ok = await copyText(input?.value || '');
    showToast(ok ? 'Link copiado' : 'Não consegui copiar');
  } else if (action === 'revoke') {
    await revokeShareNow(trip);
  }
}

/* ---------- HUD / status ---------- */

function cityLabel(city) {
  if (!city?.name) return '';
  return city.state ? `${city.name} · ${city.state}` : city.name;
}

function renderCityPill() {
  const label = cityLabel(state.currentCity);
  if (!label) {
    el.cityPill.classList.add('hidden');
    el.cityPill.textContent = '';
    return;
  }
  el.cityPill.textContent = label;
  el.cityPill.classList.remove('hidden');
}

function renderTripHUD() {
  const trip = state.activeTrip;
  // Na tela cheia este quadro está escondido; é redesenhado ao sair dela.
  if (state.focusMode) return;
  if (!trip) {
    updateStageCountdown(null);
    el.tripStrip.classList.add('hidden');
    el.hudHint.textContent = 'Toque na velocidade para ditar o destino e iniciar';
    el.hudHint.classList.remove('hidden');
    return;
  }
  el.hudHint.classList.add('hidden');
  el.tripStrip.classList.remove('hidden');
  el.tripNameMini.textContent = trip.name;
  const miniState = trip.status === 'paused' || trip.stageState === 'paused'
    ? 'PAUSADO'
    : trip.stageState === 'briefStop'
      ? 'PARADO'
      : trip.stageState === 'awaitingDecision'
        ? 'DECISÃO'
        : trip.stageState === 'awaitingMovement'
          ? 'AGUARDANDO'
          : 'GRAVANDO';
  el.tripStatusMini.textContent = miniState;
  el.tripStatusMini.classList.toggle('paused', miniState === 'PAUSADO' || miniState === 'PARADO' || miniState === 'DECISÃO');
  updateStageCountdown(trip);
  const prog = progressText(trip);
  el.tripDestMini.textContent = prog.label;
  if (prog.hasProgress) {
    el.tripRemainMini.textContent = `${fmtDistance(trip.remainingM || 0)} · ${prog.pct}%`;
    el.tripProgressWrap.classList.remove('hidden');
    el.tripProgressBar.style.width = `${prog.pct}%`;
    el.tripEtaMini.textContent = Number.isFinite(trip.etaS) ? `Chega em ~${fmtEta(trip.etaS)}` : '';
  } else {
    el.tripRemainMini.textContent = '';
    el.tripProgressWrap.classList.add('hidden');
    el.tripProgressBar.style.width = '0%';
    el.tripEtaMini.textContent = '';
  }
  if (trip.returnRoute) {
    const back = `Volta ${fmtDistance(trip.returnRoute.distanceM)} · ~${fmtEta(trip.returnRoute.durationS)}`;
    el.tripEtaMini.textContent = el.tripEtaMini.textContent ? `${el.tripEtaMini.textContent} · ${back}` : back;
  }
  el.tripElapsedMini.textContent = fmtDuration(tripElapsed(trip));
  const city = cityLabel(state.currentCity || trip.currentCity);
  el.tripCityMini.textContent = city;
}

// Estado do envio: verde = tudo enviado ou enviando normal; vermelho = precisa de atenção.
let lastSyncStatus = null;

function syncState(status) {
  const pending = (status.pending || 0) + (status.pendingDeletes || 0);
  if (status.blocked > 0) {
    return { color: 'red', title: 'Erro no envio', explain: `${status.blocked} registro(s) não foram aceitos pelo servidor.`, action: 'Toque em TENTAR ENVIAR AGORA. Se continuar, avise o suporte com o motivo abaixo.' };
  }
  if (!state.netOnline) {
    return { color: 'red', title: 'Sem internet', explain: `${pending} registro(s) guardados no aparelho.`, action: 'Nada a fazer. Assim que a internet voltar, o envio acontece sozinho.' };
  }
  if (status.error) {
    return { color: 'red', title: 'Nova tentativa', explain: 'O último envio falhou e o app vai tentar de novo.', action: 'Aguarde ou toque em TENTAR ENVIAR AGORA.' };
  }
  // "Enviando" só quando um envio está rodando agora. Se há registros parados, avisa em vez de fingir envio.
  if (pending > 0 && state.syncPromise) {
    return { color: 'green', title: 'Enviando', explain: `${pending} registro(s) sendo enviados agora.`, action: 'Nada a fazer.' };
  }
  if (pending > 0) {
    return { color: 'red', title: 'Aguardando envio', explain: `${pending} registro(s) parado(s) no aparelho, sem envio em andamento.`, action: 'Toque em TENTAR ENVIAR AGORA. Se continuar parado, pode ser um trajeto aberto neste aparelho: encerre-o pelo menu (Encerrar trajeto).' };
  }
  return { color: 'green', title: 'Tudo enviado', explain: 'Todos os trajetos estão no servidor.', action: 'Nada a fazer.' };
}

function renderHistorySyncPill(status) {
  if (!status) return;
  lastSyncStatus = status;
  // O indicador do rodapé mostra só a internet (updateNet); o envio fica nos detalhes.
  if (activeSheetId === 'syncSheet') paintSyncSheet();
}

function paintSyncSheet() {
  const status = lastSyncStatus;
  if (!status) return;
  const s = syncState(status);
  $id('syncState').innerHTML = `<span class="sync-dot-big ${s.color === 'red' ? 'is-red' : 'is-green'}" aria-hidden="true">●</span> <b>${escapeHtml(s.title)}</b>`;
  $id('syncExplain').textContent = s.explain;
  $id('syncDetail').textContent = `${s.action}${status.error ? ` Motivo: ${status.error}` : ''}`;
}

function openSyncSheet() {
  paintSyncSheet();
  openSheet('syncSheet');
}

async function updateSyncStatus() {
  state.lastSyncStatusUpdate = Date.now();
  try {
    const status = await getOutboxStatus();
    renderHistorySyncPill(status);
    updateSummarySync(status);
  } catch { /* ignore */ }
}

function updateSummarySync(status) {
  if (!state.summaryData || activeSheetId !== 'summarySheet') return;
  const trip = state.summaryData.trip;
  if (!status) return;
  const pending = status.tripIds.includes(trip.id) || status.pending > 0;
  if (status.blocked > 0) {
    el.summarySync.textContent = `Alguns blocos falharam no envio: ${status.error || 'verifique o servidor'}. O TXT local foi preservado.`;
  } else if (pending && !state.netOnline) {
    el.summarySync.textContent = 'Salvo em TXT no aparelho. O envio ao servidor acontece quando a internet voltar.';
  } else if (pending) {
    el.summarySync.textContent = 'Salvo no aparelho e enviando ao servidor…';
  } else {
    el.summarySync.textContent = 'Trajeto salvo e sincronizado com o servidor.';
    if (trip.shareToken && shareIsActive(trip)) {
      el.summarySync.textContent += ' O link ao vivo já mostra o replay.';
    }
  }
}

/* ---------- Persistência do trajeto ativo ---------- */

async function writeTrip(trip) {
  await putTrip(stripRuntime(trip));
}

async function persistActiveTrip(force = false) {
  const trip = state.activeTrip;
  if (!trip || state.persistBusy) return;
  if (!force && Date.now() - state.lastTripPersist < 3000) return;
  state.persistBusy = true;
  state.lastTripPersist = Date.now();
  try {
    touchTiming(trip);
    await writeTrip(trip);
  } catch {
    /* quota/IDB: tenta no próximo ciclo */
  } finally {
    state.persistBusy = false;
  }
}

function addRecord(trip, record) {
  record.seq = state.nextSeq++;
  state.pendingRecords.push(record);
  return record;
}

function recordEvent(trip, type, data = null) {
  const t = Date.now();
  const record = addRecord(trip, { type: 'event', t, eventType: type, data });
  state.activeEvents.push({ seq: record.seq, t, type, data });
  return record;
}

async function flushBuffer(trip = state.activeTrip) {
  if (!trip) return false;
  while (state.flushBusy) await new Promise((resolve) => setTimeout(resolve, 25));
  if (!state.pendingRecords.length) return false;
  state.flushBusy = true;
  state.lastFlush = Date.now();
  const batch = state.pendingRecords;
  state.pendingRecords = [];
  const order = state.chunkOrder++;
  const id = `c-${String(order).padStart(6, '0')}-${Date.now().toString(36)}`;
  const createdAt = Date.now();
  const text = `${tripTxtHeader(trip)}\n${batch.map((r) => JSON.stringify(r)).join('\n')}\n`;
  try {
    const points = batch
      .filter((r) => r.type === 'point')
      .map((r) => ({
        seq: r.seq, t: r.t, lat: r.lat, lon: r.lon, alt: r.alt ?? null,
        acc: r.acc ?? null, kmh: r.kmh ?? null, heading: r.heading ?? null, mark: r.mark === true,
      }));
    const events = batch
      .filter((r) => r.type === 'event')
      .map((r) => ({ seq: r.seq, t: r.t, type: r.eventType, data: r.data ?? null }));
    await addPoints(trip.id, points);
    await addEvents(trip.id, events);
    const chunk = {
      id, tripId: trip.id, order, createdAt, text, records: batch.length,
      attempts: 0, error: null, uploadedAt: null, blocked: false,
    };
    await putChunk(chunk);
    await writeChunkFile(trip.id, id, text);
    state.lastFlush = Date.now();
    return true;
  } catch {
    state.pendingRecords = batch.concat(state.pendingRecords);
    state.chunkOrder = Math.min(state.chunkOrder, order);
    showToast('Não consegui salvar no aparelho. Vou tentar de novo.');
    return false;
  } finally {
    state.flushBusy = false;
  }
}

/* ---------- Sincronização e live ---------- */

function buildLiveState(trip, overrides = {}) {
  const fix = state.speed.lastFix;
  const city = state.currentCity || trip.currentCity || null;
  return {
    lat: fix?.lat ?? null,
    lon: fix?.lon ?? null,
    speedKmh: Number.isFinite(overrides.speedKmh) ? overrides.speedKmh : state.speed.smoothed,
    city: city?.name || null,
    state: city?.state || null,
    progress: Number.isFinite(trip.progressFrac) ? trip.progressFrac : null,
    remainingM: Number.isFinite(trip.remainingM) ? trip.remainingM : null,
    etaS: Number.isFinite(trip.etaS) ? trip.etaS : null,
    distanceM: trip.distanceM || 0,
    elapsedMs: tripElapsed(trip),
    status: trip.status,
    ...overrides,
  };
}

async function pushLive(trip, force = false) {
  if (!trip || !shareIsActive(trip) || !navigator.onLine) return;
  if (!force && Date.now() - state.lastLivePush < 5000) return;
  state.lastLivePush = Date.now();
  try {
    await postLiveState(trip.id, buildLiveState(trip));
  } catch {
    /* live é best-effort; os blocos TXT garantem o replay */
  }
}

function requestSync(manual = false) {
  if (state.syncPromise) {
    if (manual) showToast('Sincronização já em andamento');
    return state.syncPromise;
  }
  if (!navigator.onLine) {
    updateSyncStatus();
    if (manual) showToast('Sem internet. Os dados ficam salvos no aparelho.');
    return Promise.resolve({ offline: true, uploaded: 0 });
  }
  state.syncPromise = (async () => {
    try {
      const active = state.activeTrip;
      if (active && active.wantShare) await ensureShareIfNeeded(active);
      const res = await syncPending(() => {});
      const pendingLive = await getMeta('pendingLive');
      if (pendingLive?.tripId) {
        const trip = await getTrip(pendingLive.tripId);
        if (trip?.wantShare) await ensureShareIfNeeded(trip);
        const updated = await getTrip(pendingLive.tripId);
        if (updated && shareIsActive(updated)) {
          try {
            await postLiveState(updated.id, pendingLive.state);
            await setMeta('pendingLive', null);
          } catch { /* tenta na próxima sincronização */ }
        } else if (!updated?.wantShare) {
          await setMeta('pendingLive', null);
        }
      }
      if (state.activeTrip && state.activeTrip.wantShare) {
        await ensureShareIfNeeded(state.activeTrip);
        await pushLive(state.activeTrip, true);
      }
      await updateSyncStatus();
      if (state.summaryData) updateSummarySync(await getOutboxStatus());
      if (state.historyView === 'list' && !el.historyPanel.classList.contains('hidden')) {
        refreshHistoryList().catch(() => {});
      }
      if (manual) {
        if (res.error) showToast(res.error.network ? 'Sem conexão com o servidor' : (res.error.message || 'Não consegui sincronizar agora'));
        else if (res.uploaded > 0) showToast(`${res.uploaded} bloco(s) enviado(s) ao servidor`);
        else showToast('Tudo sincronizado');
      }
      return res;
    } catch (err) {
      if (manual) showToast(err.network ? 'Sem conexão com o servidor' : (err.message || 'Não consegui sincronizar agora'));
      await updateSyncStatus();
      return { uploaded: 0, error: err };
    } finally {
      state.syncPromise = null;
    }
  })();
  return state.syncPromise;
}

/* ---------- Cidade e progresso ---------- */

async function maybeCheckCity(trip, fix) {
  if (state.cityBusy || !navigator.onLine || trip.status !== 'active') return;
  const now = Date.now();
  const last = state.lastCityCheck;
  if (last) {
    const moved = haversine(last, fix);
    const elapsed = now - last.t;
    if (moved < 1500 && !(elapsed >= 90000 && moved >= 200)) return;
  }
  state.cityBusy = true;
  state.lastCityCheck = { lat: fix.lat, lon: fix.lon, t: now };
  try {
    const place = await reverseGeocode(fix.lat, fix.lon);
    if (!place?.name) return;
    const current = state.currentCity || trip.currentCity;
    if (!current) {
      const city = { name: place.name, state: place.state || null };
      state.currentCity = city;
      trip.currentCity = city;
      trip.cityLat = fix.lat;
      trip.cityLon = fix.lon;
      if (!Array.isArray(trip.cityVisits)) trip.cityVisits = [];
      trip.cityVisits.push({ name: city.name, state: city.state, enteredAt: now });
      renderCityPill();
      renderTripHUD();
      persistActiveTrip(true);
      return;
    }
    if (place.name === current.name) {
      state.cityCandidate = null;
      return;
    }
    const cand = state.cityCandidate;
    const cityDist = trip.cityLat != null && trip.cityLon != null
      ? haversine({ lat: trip.cityLat, lon: trip.cityLon }, fix)
      : 0;
    const seen = cand && cand.name === place.name ? cand.count + 1 : 1;
    state.cityCandidate = { name: place.name, state: place.state || null, count: seen };
    if (seen < 2 && cityDist < 5000) return;

    const previous = current;
    const next = { name: place.name, state: place.state || null };
    state.currentCity = next;
    trip.currentCity = next;
    trip.cityLat = fix.lat;
    trip.cityLon = fix.lon;
    if (!Array.isArray(trip.cityVisits)) trip.cityVisits = [];
    trip.cityVisits.push({ name: next.name, state: next.state, enteredAt: now });
    state.cityCandidate = null;
    renderCityPill();
    recordEvent(trip, 'city_enter', {
      from: previous.name, city: next.name, state: next.state, lat: fix.lat, lon: fix.lon,
    });
    announce(`Acabamos de entrar em ${next.name}${next.state ? `, ${next.state}` : ''}.`, { kind: 'city', interrupt: false });
    vibrate([25, 70, 25]);
    persistActiveTrip(true);
    flushBuffer(trip).then(() => requestSync());
  } catch {
    /* sem internet ou geocodificação indisponível: mantém a última cidade */
  } finally {
    state.cityBusy = false;
  }
}

function refreshProgress(trip, fix, kmh) {
  if (!fix) return;
  if (trip.route?.points?.length >= 2) {
    const p = progressOnRoute(trip.route.points, fix);
    if (p) {
      const prevMax = Number.isFinite(trip.progressM) ? trip.progressM : 0;
      const progressM = Math.max(prevMax, p.progressM);
      trip.progressM = progressM;
      trip.progressFrac = clamp(progressM / p.totalM, 0, 1);
      trip.remainingM = Math.max(0, p.totalM - progressM);
      trip.progressTotalM = p.totalM;
      trip.progressStraight = false;
      trip.offRouteM = p.offRouteM;
      trip.etaS = estimateEta(trip.remainingM, kmh, trip.route.durationS, p.totalM);
      return;
    }
  }
  if (trip.destinationLat != null && trip.destinationLon != null && trip.startLat != null && trip.startLon != null) {
    const start = { lat: trip.startLat, lon: trip.startLon };
    const dest = { lat: trip.destinationLat, lon: trip.destinationLon };
    const p = straightProgress(start, dest, fix);
    if (p) {
      trip.progressM = p.progressM;
      trip.progressFrac = p.fraction;
      trip.remainingM = p.remainingM;
      trip.progressTotalM = p.totalM;
      trip.progressStraight = true;
      trip.etaS = estimateEta(p.remainingM, kmh, null, p.totalM);
    }
  }
}

async function prepareRoute(trip) {
  if (!trip || trip.route?.points?.length >= 2 || !navigator.onLine) return;
  if (trip.destinationLat == null || trip.destinationLon == null) return;
  if (trip._routeBusy) return;
  const from = trip.startLat != null && trip.startLon != null
    ? { lat: trip.startLat, lon: trip.startLon }
    : (state.speed.lastFix ? { lat: state.speed.lastFix.lat, lon: state.speed.lastFix.lon } : null);
  if (!from) return;
  trip._routeBusy = true;
  try {
    const route = await requestRoute(from, { lat: trip.destinationLat, lon: trip.destinationLon });
    if (!route?.points?.length) throw new Error('Rota vazia');
    const points = downsampleRoute(route.points, 1800);
    trip.route = {
      provider: route.provider || 'osrm',
      points,
      distanceM: route.distanceM,
      durationS: route.durationS,
    };
    trip.plannedDistanceM = route.distanceM;
    trip.plannedDurationS = route.durationS;
    trip.routeStatus = 'ready';
    trip.returnRoute = await requestReturnRoute({ lat: trip.destinationLat, lon: trip.destinationLon }, from);
    if (state.speed.lastFix) refreshProgress(trip, state.speed.lastFix, state.speed.smoothed);
    if (state.activeTrip?.id === trip.id) {
      renderTripHUD();
      if (activeSheetId === 'tripSheet') refreshTripSheetLive();
    }
    await persistActiveTrip(true);
    if (navigator.onLine) pushTripRemote(stripRuntime(trip)).catch(() => {});
    showToast(`Rota calculada: ${fmtDistance(route.distanceM)} · ${fmtEta(route.durationS)}`);
  } catch (err) {
    trip.routeStatus = err.network ? 'offline' : 'error';
    trip.routeError = err.message || 'Rota indisponível';
    await persistActiveTrip(true);
  } finally {
    trip._routeBusy = false;
  }
}

/* ---------- Lembretes e velocidade ---------- */

function checkReminders(trip) {
  if (!trip || trip.status !== 'active') return;
  const cfg = trip.settings || {};
  const reminders = cfg.reminders || [];
  if (!reminders.length) return;
  if (!trip.firedReminders) trip.firedReminders = {};
  const elapsedMin = tripElapsed(trip) / 60000;
  let changed = false;
  for (const r of reminders) {
    if (!(r.afterMin > 0) || elapsedMin < r.afterMin) continue;
    const repeat = r.repeatMin > 0 ? r.repeatMin : 0;
    const due = repeat ? Math.floor((elapsedMin - r.afterMin) / repeat) + 1 : 1;
    const fired = trip.firedReminders[r.id] || 0;
    if (due > fired) {
      trip.firedReminders[r.id] = due;
      changed = true;
      recordEvent(trip, 'reminder_due', { id: r.id, label: r.label });
      announce(`Lembrete: ${r.label}.`, { kind: 'reminder' });
      vibrate([30, 80, 30]);
    }
  }
  if (changed) {
    persistActiveTrip(true);
    flushBuffer(trip).then(() => requestSync());
  }
}

function handleOverspeed(trip, speed) {
  if (!state.overspeed) return;
  if (!state.settings.overspeedAlert) return;
  const now = Date.now();
  if (now - state.lastOverspeedAlertAt < 15000) return;
  state.lastOverspeedAlertAt = now;
  const limit = Math.round(state.settings.overspeedLimit);
  announce(`Atenção: velocidade acima de ${limit} quilômetros por hora.`, { kind: 'alert' });
  vibrate([50, 80, 50]);
  if (trip && trip.status === 'active') {
    recordEvent(trip, 'speed_alert', { speedKmh: Math.round(speed), limit });
  }
}

/* ---------- GPS ---------- */

function maybeAddTrackPoint(trip, fix, kmh) {
  if (!Array.isArray(state.activePoints)) state.activePoints = [];
  if (state.activePoints.length >= MAX_TRACK) return false;
  const last = state.activePoints[state.activePoints.length - 1];
  if (last) {
    const moved = haversine({ lat: last.lat, lon: last.lon }, fix);
    const elapsed = (fix.t - last.t) / 1000;
    if (moved < 1 && elapsed < 2) return false;
  }
  const record = addRecord(trip, {
    type: 'point', t: fix.t, lat: fix.lat, lon: fix.lon, alt: fix.alt,
    acc: fix.acc, kmh: Math.round(kmh * 10) / 10, heading: fix.heading, mark: false,
  });
  state.activePoints.push({
    seq: record.seq, t: record.t, lat: record.lat, lon: record.lon, alt: record.alt,
    acc: record.acc, kmh: record.kmh, heading: record.heading, mark: false,
  });
  return true;
}

function onPosition(pos) {
  const c = pos.coords;
  const t = pos.timestamp || Date.now();
  const acc = Number.isFinite(c.accuracy) ? c.accuracy : 999;
  const fix = {
    lat: c.latitude,
    lon: c.longitude,
    alt: Number.isFinite(c.altitude) ? c.altitude : null,
    acc,
    t,
    heading: Number.isFinite(c.heading) && c.heading >= 0 && c.heading <= 360 ? c.heading : null,
  };
  state.speed.lastSeenFix = fix;
  state.speed.lastSeenAt = Date.now();

  const prev = state.speed.lastFix;
  let dt = 0;
  let calcSpeed = null;
  if (prev) {
    dt = (t - prev.t) / 1000;
    if (dt > 0.2 && dt < 30) {
      const d = haversine(prev, fix);
      if (d < 500) {
        const minMove = Math.max(1.2, acc * 0.25);
        calcSpeed = d > minMove ? d / dt : 0;
        if (fix.heading == null && d > 3 && dt > 0.5) fix.heading = normHeading(bearing(prev, fix));
      }
    }
  }

  let raw = null;
  const gpsSpeed = Number.isFinite(c.speed) ? c.speed : null;
  if (gpsSpeed != null && gpsSpeed >= 0 && gpsSpeed < 130) raw = gpsSpeed;
  else if (calcSpeed != null && calcSpeed < 130) raw = calcSpeed;
  if (raw == null) raw = 0;
  if (acc > 80) raw = Math.min(raw, 8);

  const kmhRaw = raw * 3.6;
  if (!state.speed.has) {
    state.speed.smoothed = kmhRaw;
    state.speed.has = true;
  } else {
    const alpha = kmhRaw < state.speed.smoothed ? 0.7 : 0.55;
    state.speed.smoothed += (kmhRaw - state.speed.smoothed) * alpha;
  }
  if (kmhRaw < 0.5 && state.speed.smoothed < 5) state.speed.smoothed = 0;
  if (state.speed.smoothed < 0.6) state.speed.smoothed = 0;
  const kmh = state.speed.smoothed;
  maybeAutoRecord(kmh);
  maybeSpeakSpeed(kmh);

  state.geoBlocked = false;
  state.speed.currentAlt = fix.alt;
  state.speed.currentAcc = acc;
  if (fix.heading != null) state.speed.heading = fix.heading;

  updateCompass();
  state.history.push({ t, kmh });
  pruneHistory(t);

  const shownKmh = state.testSpeed != null ? state.testSpeed : kmh;
  renderSpeed(shownKmh);
  const { wasOver, isOver } = updateSpeedAppearance(shownKmh);
  if (state.testSpeed == null && isOver && !wasOver) handleOverspeed(state.activeTrip, kmh);

  if (acc <= 20) setGps('ok', `GPS ativo · ±${Math.round(acc)} m`);
  else if (acc <= 60) setGps('warn', `Sinal médio · ±${Math.round(acc)} m`);
  else setGps('err', `Sinal fraco · ±${Math.round(acc)} m`);
  setGpsPower(true);

  const trip = state.activeTrip;
  const stageNow = Date.now();
  if (trip) {
    const stageFix = { ...fix, kmh };
    if (trip.background) reconcileTripAfterBackground(stageFix, stageNow);
    if (trip.status === 'active') {
      const stageActions = applyStageFix(trip, stageNow, stageFix);
      if (stageActions.length) handleStageActions(trip, stageActions, { now: stageNow });
    }
    if (document.hidden) updateBackgroundSnapshot(trip, stageFix);
  }
  // Hodômetro: não depende da tela nem do intervalo entre leituras (travada, túnel, app em segundo plano).
  // Sem trajeto em andamento também conta, no total do dia; ali exige velocidade maior, para o GPS não somar com o carro parado.
  const recording = trip?.status === 'active';
  const step = odometerStep(state.odoAnchor, fix, {
    kmh, maxAccuracy: ACCEPT_ACCURACY, minKmh: recording ? undefined : MOVE_KMH,
  });
  state.odoAnchor = step.anchor;
  if (recording) trip.distanceM += step.addM;
  else if (step.addM) addFreeDistance(step.addM);
  if (kmh >= MOVE_KMH) state.lastMovingAt = Date.now();
  if (trip && trip.status === 'active' && prev && dt > 0.2 && dt < 30) {
    const accepted = acc <= ACCEPT_ACCURACY;
    if (trip.distanceM >= randomNextAtM) {
      rotateRandomScenario();
      // A cada 5 km o app entra em tela cheia sozinho, se ainda não estiver nela.
      if (!state.focusMode) enterFocusMode();
    }
    if (kmh >= MOVING_SPEED) trip.movingMs += Math.min(dt, 5) * 1000;
    if (accepted) {
      const margin = acc <= 25 ? 0.2 : acc <= 45 ? 2 : 5;
      if (kmh >= 3 && kmh > (trip.maxSpeedKmh || 0) + margin) trip.maxSpeedKmh = kmh;
      updateAltitude(fix);
      if (kmh >= 3 && kmh > state.maxSpeed + margin) registerMax(kmh, fix);
      if (trip.startLat == null || trip.startLon == null) {
        trip.startLat = fix.lat;
        trip.startLon = fix.lon;
        if (trip.destinationLat != null && trip.destinationLon != null && trip.routeStatus !== 'ready') {
          prepareRoute(trip);
        }
      }
      maybeAddTrackPoint(trip, fix, kmh);
      refreshProgress(trip, fix, kmh);
      maybeCheckCity(trip, fix);
      if (state.pendingRecords.length >= 5) {
        flushBuffer(trip).then(() => requestSync());
      }
    }
    renderTripHUD();
    if (activeSheetId === 'tripSheet') refreshTripSheetLive();
  }

  if (!el.dataPanel.classList.contains('hidden')) {
    updateDataPanel();
    drawSpark();
    drawRoute();
  }
  renderKmToday();

  state.speed.lastFix = fix;
}

function onGeoError(err) {
  state.speed.has = false;
  state.speed.smoothed = 0;
  refreshSpeedDisplay();
  if (!err || err.code !== 3) setGpsPower(false);
  if (err && err.code === 1) {
    state.geoBlocked = true;
    setGps('err', 'Localização bloqueada');
    showToast('GPS desligado ou bloqueado. Toque no ícone GPS no rodapé para ver como liberar', 6000, 'alert');
    if (state.activeTrip?.status === 'active') pauseTrip('GPS bloqueado — trajeto pausado');
  } else if (err && err.code === 3) {
    setGps('warn', 'GPS sem resposta');
  } else {
    setGps('warn', 'Sem sinal de GPS');
  }
  if (activeSheetId === 'geoSheet') updateGeoSheet();
}

function stopWatch() {
  if (state.watchId == null) return;
  try { navigator.geolocation.clearWatch(state.watchId); } catch { /* ignore */ }
  state.watchId = null;
}

function startWatch() {
  if (state.watchId != null) return;
  if (!('geolocation' in navigator)) {
    setGps('err', 'Geolocalização indisponível');
    showToast('Este navegador não suporta geolocalização');
    return;
  }
  state.watchStartedAt = Date.now();
  state.watchId = navigator.geolocation.watchPosition(onPosition, onGeoError, {
    enableHighAccuracy: true,
    maximumAge: 0,
    timeout: 12000,
  });
}

// O Android às vezes para de entregar posições (troca de tela, economia de bateria) sem avisar: religa o GPS.
function reviveWatch(silentMs) {
  if (document.hidden || state.watchId == null || state.geoBlocked) return;
  if (Date.now() - Math.max(state.speed.lastSeenAt, state.watchStartedAt) < silentMs) return;
  stopWatch();
  startWatch();
}

function retryGeolocation() {
  stopWatch();
  setGps('idle', 'Buscando GPS…');
  state.geoBlocked = false;
  closeSheets();
  startWatch();
  showToast('Tentando acessar o GPS…');
}

function updateGeoSheet() {
  if (!el.geoStatusBox) return;
  const blocked = state.geoBlocked;
  el.geoStatusBox.classList.toggle('is-blocked', blocked);
  el.geoStatusBox.textContent = blocked
    ? 'A localização está bloqueada para este site. O velocímetro só volta a marcar com o GPS liberado.'
    : 'O GPS está sendo buscado. Em locais fechados pode levar alguns segundos ou ficar sem sinal.';
  if (el.geoSecureNote) el.geoSecureNote.classList.toggle('hidden', window.isSecureContext !== false);
}

function openGeoSheet() {
  el.toast.classList.remove('show');
  closeSheets();
  closeConfigPanel();
  if (!el.dataPanel.classList.contains('hidden')) applyDataPanelOpen(false, false);
  updateGeoSheet();
  openSheet('geoSheet');
}

/* ---------- Velocidade de teste ---------- */

function setTestSpeedFromInput() {
  if (!el.speedTestInput) return;
  const digits = el.speedTestInput.value.replace(/\D/g, '').slice(0, 3);
  if (el.speedTestInput.value !== digits) el.speedTestInput.value = digits;
  const active = digits.length > 0;
  state.testSpeed = active ? clamp(Number(digits), 0, 999) : null;
  el.speedTest?.classList.toggle('is-active', active);
  el.speedTestClear?.classList.toggle('hidden', !active);
  const shown = displaySpeedKmh();
  renderSpeed(shown);
  updateSpeedAppearance(shown);
}

function clearTestSpeed() {
  if (!el.speedTestInput) return;
  el.speedTestInput.value = '';
  setTestSpeedFromInput();
}

/* ---------- Volta do trajeto (destino -> origem) ---------- */

// Mostra quanto custa voltar do destino ao ponto de partida. Falha silenciosa: é informação extra.
async function requestReturnRoute(destination, origin) {
  try {
    const back = await requestRoute(destination, origin);
    return back?.distanceM ? { distanceM: back.distanceM, durationS: back.durationS } : null;
  } catch {
    return null;
  }
}

/* ---------- Aviso de GPS ligado / desligado ---------- */

let gpsPowered;

// Só fala (e toca o aviso), sem banner na tela.
function setGpsPower(on) {
  if (gpsPowered === on) return;
  gpsPowered = on;
  const volume = state.settings.volume;
  if (volume <= 0) return;
  const text = on ? 'GPS ligado' : 'GPS desligado';
  if (state.settings.sound) { muteMicFor(700); audio.chime('alert', volume); }
  if (state.settings.voice) { muteMicFor(text.length * 90 + 600); audio.speak(text, { volume, interrupt: false }); }
}

/* ---------- Placa acima do velocímetro (tela cheia) ---------- */

function refreshFocusPlate() {
  const txt = el.focusPlate?.querySelector('.focus-plate-txt');
  if (txt) txt.textContent = state.settings.plate || '';
}

/* ---------- Tela cheia focada no velocímetro ---------- */

function enterFocusMode() {
  if (state.focusMode) return;
  state.focusMode = true;
  // O guia da primeira visita reage ao redimensionamento da tela cheia e fecharia sozinho; encerra antes.
  endTour();
  document.body.classList.add('focus-mode');
  refreshFocusPlate();
  syncScenarioBg();
  closeSheets();
  closeConfigPanel();
  if (!el.dataPanel.classList.contains('hidden')) applyDataPanelOpen(false, false);
  if (!el.historyPanel.classList.contains('hidden')) hideHistoryPanel();
  if (!el.camWindow.classList.contains('hidden')) closeCamWindow();
  el.fullscreenBtn?.setAttribute('aria-pressed', 'true');
  // Sem isto a tela apagava na tela cheia sem trajeto, e o GPS parava junto.
  acquireWakeLock();
}

function exitFocusMode() {
  if (!state.focusMode) return;
  state.focusMode = false;
  document.body.classList.remove('focus-mode');
  syncScenarioBg();
  el.fullscreenBtn?.setAttribute('aria-pressed', 'false');
  renderTripHUD();
  if (state.activeTrip?.status !== 'active') releaseWakeLock();
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}

async function acquireWakeLock() {
  if (state.wakeLock || !('wakeLock' in navigator)) return;
  try {
    state.wakeLock = await navigator.wakeLock.request('screen');
    state.wakeLock.addEventListener('release', () => { state.wakeLock = null; });
  } catch {
    state.wakeLock = null;
  }
}

function releaseWakeLock() {
  if (state.focusMode) return;
  if (state.wakeLock) {
    try { state.wakeLock.release(); } catch { /* ignore */ }
    state.wakeLock = null;
  }
}

/* ---------- Iniciar / pausar / finalizar ---------- */

function buildReminderConfig() {
  return {
    checklist: state.settings.checklist.map((it) => ({ id: it.id, label: it.label })),
    reminders: state.settings.reminders.map((it) => ({
      id: it.id, label: it.label, afterMin: it.afterMin, repeatMin: it.repeatMin,
    })),
  };
}

async function startTrip({ withVideo = false, noDest = false } = {}) {
  if (startTripBusy) return;
  if (state.activeTrip) return;
  audio.unlock();
  const existing = state.speed.lastFix;
  const startPos = existing ? { lat: existing.lat, lon: existing.lon } : null;
  const name = el.tripNameInput.value.trim() || autoTripName();
  const dest = noDest ? null : state.selectedDestination;
  const typedDest = noDest ? '' : el.destInput.value.trim();
  const wantShare = el.liveCheck.checked;
  startTripBusy = true;
  el.startTripBtn.disabled = true;
  if (el.startVideoBtn) el.startVideoBtn.disabled = true;
  try {
    const now = Date.now();
    const trip = {
      id: uuid(),
      name,
      startedAt: now,
      endedAt: null,
      status: 'active',
      destinationName: dest?.name || typedDest || null,
      destinationLat: dest?.lat ?? null,
      destinationLon: dest?.lon ?? null,
      plannedDistanceM: null,
      plannedDurationS: null,
      route: null,
      routeStatus: 'pending',
      distanceM: 0,
      movingMs: 0,
      elapsedMs: 0,
      activeMs: 0,
      resumeAt: now,
      maxSpeedKmh: 0,
      settings: buildReminderConfig(),
      wantShare,
      shareToken: null,
      shareExpiresAt: null,
      progressM: 0,
      progressFrac: null,
      progressTotalM: null,
      progressStraight: false,
      remainingM: null,
      etaS: null,
      firedReminders: {},
      cityVisits: [],
      currentCity: null,
      cityLat: null,
      cityLon: null,
      startLat: startPos?.lat ?? null,
      startLon: startPos?.lon ?? null,
    };
    initStages(trip, now);

    state.activeTrip = trip;
    state.activePoints = [];
    state.activeEvents = [];
    randomNextAtM = RANDOM_STEP_M;
    if (state.settings.gaugeScenario === RANDOM_SCENARIO) applyScenario(RANDOM_SCENARIO);
    state.pendingRecords = [];
    state.nextSeq = 1;
    state.chunkOrder = 1;
    state.flushBusy = false;
    state.lastFlush = Date.now();
    state.lastTripPersist = Date.now();
    state.lastLivePush = 0;
    state.lastCityCheck = null;
    state.cityCandidate = null;
    state.cityBusy = false;
    state.currentCity = null;
    state.overspeed = false;
    state.speed.lastFix = null;
    state.odoAnchor = null;
    state.summaryData = null;
    lastAction = null;

    await putTrip(stripRuntime(trip));
    await setMeta('activeTripId', trip.id);
    recordEvent(trip, 'trip_started', { name: trip.name, destination: trip.destinationName });
    renderCityPill();
    updateModeUI();
    closeSheets();
    acquireWakeLock();
    vibrate(25);

    const checklist = trip.settings.checklist.map((c) => c.label);
    if (!runChecklistModal(checklist)) {
      announce(`Atenção, motorista! Trajeto ${trip.name} iniciado. Boa viagem!`, { kind: 'reminder', interrupt: true });
    }
    startVoiceCommands();

    await flushBuffer(trip);
    requestSync(false);
    if (trip.destinationLat != null && trip.destinationLon != null) prepareRoute(trip);
    if (trip.wantShare) ensureShareIfNeeded(trip);
    // INICIAR + VÍDEO: começa a transmissão junto com o trajeto. O erro só aparece se falhar.
    if (withVideo && state.whip.phase === 'idle') {
      if (await fetchWhipFresh()) await startWhipBroadcast();
      if (state.whip.phase === 'error') {
        el.startError.textContent = 'Trajeto iniciado, mas o vídeo não começou. Veja o retorno da OpenVibe na câmera.';
        el.startError.classList.remove('hidden');
      }
    }
  } catch (err) {
    state.activeTrip = null;
    el.startError.textContent = err?.message || 'Não consegui iniciar o trajeto';
    el.startError.classList.remove('hidden');
    updateModeUI();
  } finally {
    startTripBusy = false;
    el.startTripBtn.disabled = false;
    if (el.startVideoBtn) el.startVideoBtn.disabled = false;
  }
}

function updateModeUI() {
  if (!state.activeTrip) {
    closeStageDecisionModal();
    updateStageCountdown(null);
    if (voiceMenuOpen()) closeVoiceMenu({ restoreFocus: false });
  } else if (voiceMenuOpen()) {
    updateVoiceMenuUI();
  }
  renderTripHUD();
  // Trajeto rodando (não pausado): a barra e os botões de opções ficam bloqueados; só a tela cheia segue disponível.
  document.body.classList.toggle('trip-live', state.activeTrip?.status === 'active');
  updateCamAvailability();
  if (state.activeTrip) {
    el.speedTap.setAttribute('aria-label', `Velocidade atual. Trajeto ${state.activeTrip.name} em andamento. Toque para abrir controles.`);
  } else {
    el.speedTap.setAttribute('aria-label', 'Velocidade atual. Toque para ditar o destino e iniciar um trajeto.');
  }
}

function activeElapsedAt(trip, now) {
  if (!trip) return 0;
  if (trip.status === 'active') return (trip.activeMs || 0) + Math.max(0, now - (trip.resumeAt || now));
  return trip.elapsedMs ?? trip.activeMs ?? 0;
}

async function finalizePausedTrip(trip, now, reasonText = '') {
  const elapsed = activeElapsedAt(trip, now);
  trip.activeMs = elapsed;
  trip.elapsedMs = elapsed;
  trip.resumeAt = 0;
  trip.status = 'paused';
  state.speed.lastFix = null;
  state.odoAnchor = null;
  syncStageTotals(trip);
  recordEvent(trip, 'trip_paused', { elapsedMs: elapsed });
  releaseWakeLock();
  await flushBuffer(trip);
  await writeTrip(trip);
  if (navigator.onLine) pushLive(trip, true);
  updateModeUI();
  if (activeSheetId === 'tripSheet') renderTripSheet();
  setTransmissionPaused(true);
  updateStageCountdown(trip);
  showToast(reasonText || 'Trajeto pausado');
  vibrate(20);
  setLastAction('Cancelar a pausa e retomar o trajeto?', resumeTrip);
  requestSync(false);
}

async function pauseTrip(reasonText, at = 0) {
  const trip = state.activeTrip;
  if (!trip || trip.status !== 'active') return;
  const now = Date.now();
  const effectiveAt = at ? Math.min(at, now) : now;
  const actions = pauseStages(trip, effectiveAt);
  handleStageActions(trip, actions, { now: effectiveAt, silent: true });
  closeStageDecisionModal();
  await finalizePausedTrip(trip, now, reasonText);
}

async function resumeTrip() {
  const trip = state.activeTrip;
  if (!trip || trip.status !== 'paused') return;
  const now = Date.now();
  const actions = resumeStages(trip, now);
  handleStageActions(trip, actions, { now, silent: true });
  trip.status = 'active';
  trip.elapsedMs = trip.activeMs || 0;
  trip.resumeAt = now;
  state.speed.lastFix = null;
  state.odoAnchor = null;
  syncStageTotals(trip);
  recordEvent(trip, 'trip_resumed', { elapsedMs: trip.activeMs || 0 });
  acquireWakeLock();
  await writeTrip(trip);
  updateModeUI();
  if (activeSheetId === 'tripSheet') renderTripSheet();
  setTransmissionPaused(false);
  showToast('Trajeto retomado — nova etapa começa ao andar');
  vibrate(20);
  if (navigator.onLine) {
    pushLive(trip, true);
    if (trip.destinationLat != null && trip.destinationLon != null && trip.routeStatus !== 'ready') prepareRoute(trip);
  }
  setLastAction('Pausar o trajeto de novo?', () => pauseTrip());
  requestSync(false);
}

function renderSummary() {
  const data = state.summaryData;
  if (!data) return;
  const { trip, points } = data;
  el.summaryTitle.textContent = trip.name;
  const avg = tripAvg(trip);
  const cities = (trip.cityVisits || []).map((c) => c.name).filter(Boolean);
  const stops = stopsSummary(trip);
  const extra = [];
  if (stops.pausedMs > 0) extra.push(`<div class="summary-stat"><small>PAUSADO</small><b>${fmtDuration(stops.pausedMs)}</b></div>`);
  if (stops.gapMs > 0) extra.push(`<div class="summary-stat"><small>SEM DADOS</small><b>${fmtDuration(stops.gapMs)}</b></div>`);
  el.summaryStats.innerHTML = `
    <div class="summary-stat"><small>DISTÂNCIA</small><b>${fmtDistance(trip.distanceM || 0)}</b></div>
    <div class="summary-stat"><small>DURAÇÃO</small><b>${fmtDuration(trip.elapsedMs || 0)}</b></div>
    <div class="summary-stat"><small>TRECHOS</small><b>${stops.stageCount} trecho(s)</b></div>
    <div class="summary-stat"><small>TEMPO PARADO</small><b>${fmtDuration(stops.stoppedMs)} · ${stops.count} parada(s)</b></div>
    <div class="summary-stat"><small>VELOCIDADE MÉDIA</small><b>${fmt1(avg)} km/h</b></div>
    <div class="summary-stat"><small>VELOCIDADE MÁXIMA</small><b>${fmt1(trip.maxSpeedKmh || 0)} km/h</b></div>
    <div class="summary-stat"><small>PONTOS GPS</small><b>${fmtInt(points.length)}</b></div>
    ${extra.join('')}
    <div class="summary-stat"><small>CIDADES</small><b>${cities.length ? escapeHtml(cities.join(', ')) : '—'}</b></div>`;
  el.summarySync.textContent = '';
  openSheet('summarySheet');
  updateSyncStatus();
}

async function finalizeFinishedTrip(trip, now) {
  stopVoiceCommands();
  audio.unlock();
  const elapsed = activeElapsedAt(trip, now);
  closeStageDecisionModal();
  updateStageCountdown(null);
  syncStageTotals(trip);
  trip.activeMs = elapsed;
  trip.elapsedMs = elapsed;
  trip.resumeAt = 0;
  trip.endedAt = now;
  trip.status = 'finished';
  const stageInfo = stageSummary(trip, now);
  // Finalizar o trajeto encerra a transmissão (a única forma além do PARAR TRANSMISSÃO).
  await stopWhipBroadcast('trajeto finalizado');
  recordEvent(trip, 'trip_finished', {
    distanceM: Math.round(trip.distanceM || 0),
    elapsedMs: elapsed,
    stages: stageInfo.stageCount,
    stops: stageInfo.stopCount,
  });
  releaseWakeLock();
  const points = state.activePoints.slice();
  const events = state.activeEvents.slice();
  await flushBuffer(trip);
  await writeTrip(trip);
  await setMeta('activeTripId', null);
  if (trip.wantShare) {
    try { await setMeta('pendingLive', { tripId: trip.id, state: buildLiveState(trip, { status: 'finished' }) }); } catch { /* ignore */ }
  }
  state.summaryData = { trip, points, events };
  state.activeTrip = null;
  state.activePoints = [];
  state.activeEvents = [];
  state.pendingRecords = [];
  state.currentCity = null;
  state.overspeed = false;
  state.cityCandidate = null;
  state.lastCityCheck = null;
  state.lastLivePush = 0;
  renderCityPill();
  refreshSpeedDisplay();
  updateModeUI();
  closeSheets();
  announce(`Trajeto encerrado: ${fmtDistance(trip.distanceM || 0)} em ${fmtDuration(elapsed)}.`, { kind: 'finish' });
  vibrate([30, 80, 30]);
  computeKmTodayBase().catch(() => {});
  renderSummary();
  setLastAction('Retomar o trajeto encerrado?', reopenLastTrip);
  requestSync(false);
  startIdleVoice();
}

async function finishTrip() {
  const trip = state.activeTrip;
  if (!trip) return;
  const now = Date.now();
  if (trip.stageState !== 'finished') {
    const actions = finishStages(trip, now);
    handleStageActions(trip, actions, { now, silent: true });
  }
  closeStageDecisionModal();
  await finalizeFinishedTrip(trip, now);
}

const REOPEN_MS = 2 * 3600000;

// Encerrou por engano: o último trajeto volta a andar. O tempo entre encerrar e retomar conta como pausa.
async function reopenLastTrip() {
  if (state.activeTrip) return;
  const trip = (await getAllTrips())
    .filter((t) => t.status === 'finished' && Date.now() - (t.endedAt || 0) < REOPEN_MS)
    .sort((a, b) => b.endedAt - a.endedAt)[0];
  if (!trip) {
    showToast('Nenhum trajeto encerrado nas últimas 2 horas', 3600);
    voiceSay('Não há trajeto encerrado há pouco para retomar.');
    return;
  }
  Object.assign(trip, { status: 'paused', stageState: 'paused', pausedAt: trip.endedAt, endedAt: null, resumeAt: 0 });
  await writeTrip(trip);
  await setMeta('activeTripId', trip.id);
  await setMeta('pendingLive', null);
  closeSheets({ skipAnim: true });
  if (!el.historyPanel.classList.contains('hidden')) hideHistoryPanel();
  state.summaryData = null;
  await restoreActiveTrip();
  await resumeTrip();
  lastAction = null;
  computeKmTodayBase().catch(() => {});
  startVoiceCommands();
  voiceSay('Trajeto retomado.');
}

/* ---------- Menu: mostra só o que vale para o estado do trajeto ---------- */

// Sem trajeto: opções do app. Com trajeto em andamento ou pausado: só Tela, Pausar/Retomar e Encerrar.
function updateMenu() {
  const trip = state.activeTrip;
  const inTrip = !!trip && trip.status !== 'finished';
  const paused = inTrip && trip.status === 'paused';
  document.querySelectorAll('#menuSheet [data-menu-scope]').forEach((item) => {
    const scope = item.dataset.menuScope;
    item.hidden = !(scope === 'any' || (scope === 'idle' && !inTrip) || (scope === 'trip' && inTrip));
    if (item.dataset.menuTarget === 'pauseBtn') item.querySelector('b').textContent = paused ? 'Retomar' : 'Pausar';
  });
  const text = $id('menuStateText');
  if (text) text.textContent = inTrip ? (paused ? 'Trajeto pausado' : 'Trajeto em andamento') : 'Nenhum trajeto em andamento';
  $id('menuState')?.classList.toggle('is-live', inTrip && !paused);
  $id('menuState')?.classList.toggle('is-paused', paused);
  $id('menuSheet')?.classList.toggle('in-trip', inTrip);
}

/* ---------- Transmissão acompanha o trajeto ---------- */

function isTransmitting() {
  return state.whip.phase !== 'idle' && state.whip.phase !== 'error';
}

// Trajeto pausado = envio pausado (a conexão continua). Retomado = envio volta.
function setTransmissionPaused(paused) {
  const whip = state.whip;
  if (!whip.pc || (whip.phase !== 'live' && whip.phase !== 'connecting')) return;
  whip.paused = paused;
  for (const sender of whip.pc.getSenders()) {
    if (sender.track) sender.track.enabled = !paused;
  }
  setWhipStatus(paused ? 'Transmissão pausada (trajeto pausado)' : 'AO VIVO no OpenVibe.Live');
}

/* ---------- Etapas, paradas e tolerância de 30 s ---------- */

function currentFixForStages(kmh = state.speed.smoothed) {
  const f = state.speed.lastFix;
  return {
    lat: f?.lat ?? null,
    lon: f?.lon ?? null,
    acc: f?.acc ?? null,
    t: f?.t ?? Date.now(),
    kmh,
  };
}

function syncStageTotals(trip) {
  if (!trip) return;
  ensureStages(trip);
  const s = stageSummary(trip, Date.now());
  trip.movingMs = s.movingMs;
  trip.stoppedMs = s.stoppedMs;
  trip.pausedMs = s.pausedMs;
  trip.gapMs = s.gapMs;
}

function stageDecisionModalOpen() {
  return Boolean(el.stageDecisionModal) && !el.stageDecisionModal.classList.contains('hidden');
}

function closeStageDecisionModal() {
  state.stageDecisionOpen = false;
  if (!el.stageDecisionModal) return;
  el.stageDecisionModal.classList.add('hidden');
  if (!voiceMenuOpen() && !destVoiceModalOpen()) document.body.classList.remove('voice-modal-open');
}

function openStageDecisionModal(trip, stop) {
  if (!el.stageDecisionModal || !trip) return;
  if (trip.stageState !== 'awaitingDecision') {
    closeStageDecisionModal();
    return;
  }
  state.stageDecisionOpen = true;
  el.stageDecisionModal.classList.remove('hidden');
  document.body.classList.add('voice-modal-open');
  const openStop = stop || openStopOf(trip);
  const stopKey = openStop?.id || `${trip.id}-stop`;
  if (trip.promptVoiceStopId !== stopKey) {
    trip.promptVoiceStopId = stopKey;
    const msg = 'Você parou há 30 segundos. Nova etapa, pausar ou encerrar trajeto.';
    if (state.settings.voice) {
      muteMicFor(msg.length * 90 + 600);
      audio.speak(msg, { volume: state.settings.volume, interrupt: true });
    }
  }
  setTimeout(() => { try { el.stageNewBtn?.focus({ preventScroll: true }); } catch { /* ignore */ } }, 60);
}

function updateStageDecisionText(trip) {
  if (!el.stageDecisionStatus || !trip) return;
  const stop = openStopOf(trip);
  const total = stop ? Math.max(0, Date.now() - stop.startedAt) : 0;
  el.stageDecisionStatus.textContent = `Parado há ${fmtDuration(total)}. O que você quer fazer?`;
}

function ensureStageDecisionPrompt(trip) {
  if (!trip || trip.stageState !== 'awaitingDecision') return;
  if (document.hidden) return;
  if (stageDecisionModalOpen()) {
    updateStageDecisionText(trip);
    return;
  }
  openStageDecisionModal(trip, openStopOf(trip));
}

function handleStageActions(trip, actions, { now = Date.now(), silent = false } = {}) {
  if (!trip || !actions?.length) return;
  ensureStages(trip);
  let persist = false;
  let stageStarted = false;
  let prompted = false;
  for (const a of actions) {
    switch (a.type) {
      case 'stage_started':
        recordEvent(trip, 'stage_started', {
          index: a.stage.index, startedAt: a.stage.startedAt,
          lat: a.stage.startLat, lon: a.stage.startLon,
        });
        recordEvent(trip, 'stage_new', { index: a.stage.index, auto: Boolean(a.auto) });
        stageStarted = true;
        persist = true;
        break;
      case 'stage_ended':
        recordEvent(trip, 'stage_ended', {
          index: a.stage.index, durationMs: Math.round(a.stage.durationMs || 0),
          distanceM: Math.round(a.stage.distanceM || 0),
        });
        persist = true;
        break;
      case 'stop_started':
        recordEvent(trip, 'stop_started', {
          index: a.stop.index, at: a.stop.startedAt, lat: a.stop.lat, lon: a.stop.lon,
        });
        persist = true;
        break;
      case 'stop_ended':
        recordEvent(trip, 'stop_ended', {
          index: a.stop.index, durationMs: Math.round(a.stop.durationMs || 0),
          kind: a.stop.kind, resolution: a.stop.resolution,
        });
        if (a.stop.resolution === 'new_stage' || a.stop.resolution === 'finished') closeStageDecisionModal();
        persist = true;
        break;
      case 'prompt_decision':
        recordEvent(trip, 'stop_tolerance_expired', { index: a.stop?.index ?? null, at: a.stop?.startedAt ?? null });
        recordEvent(trip, 'decision_prompted', { index: a.stop?.index ?? null });
        prompted = true;
        persist = true;
        if (!document.hidden) openStageDecisionModal(trip, a.stop);
        break;
      case 'decision_auto':
        recordEvent(trip, 'stage_new', { auto: true });
        closeStageDecisionModal();
        if (!silent) showToast('Carro voltou a andar: nova etapa iniciada', 2800);
        persist = true;
        break;
      case 'gap_detected':
        recordEvent(trip, 'gap_detected', {
          durationMs: Math.round(a.gap.durationMs), reason: a.gap.reason,
          displacementM: a.gap.displacementM,
        });
        persist = true;
        break;
      case 'background_moving':
        recordEvent(trip, 'background_moving', {});
        persist = true;
        break;
      default:
        break;
    }
  }
  syncStageTotals(trip);
  if (stageStarted) {
    closeStageDecisionModal();
    setTransmissionPaused(false);
  }
  if (prompted) setTransmissionPaused(true);
  if (trip === state.activeTrip) {
    updateModeUI();
    if (activeSheetId === 'tripSheet') refreshTripSheetLive();
    updateStageCountdown(trip);
    if (persist) persistActiveTrip(true);
  }
}

function updateStageCountdown(trip) {
  if (!el.stopCountdown) return;
  if (!trip) {
    el.stopCountdown.classList.add('hidden');
    return;
  }
  const info = stopCountdownInfo(trip, Date.now());
  if (!info) {
    el.stopCountdown.classList.add('hidden');
    return;
  }
  const secs = Math.max(0, Math.ceil(info.remainingMs / 1000));
  el.stopCountdown.classList.remove('hidden');
  if (el.stopCountdownText) el.stopCountdownText.textContent = `${secs}s`;
}

function processStageTick(now = Date.now()) {
  const trip = state.activeTrip;
  if (!trip) {
    updateStageCountdown(null);
    closeStageDecisionModal();
    return;
  }
  ensureStages(trip);
  const actions = checkStageTimer(trip, now);
  if (actions.length) handleStageActions(trip, actions, { now });
  if (trip.stageState === 'awaitingDecision') ensureStageDecisionPrompt(trip);
  updateStageCountdown(trip);
  syncStageTotals(trip);
}

async function handleStageDecision(decision) {
  const trip = state.activeTrip;
  if (!trip) {
    closeStageDecisionModal();
    return;
  }
  const now = Date.now();
  if (trip.stageState !== 'awaitingDecision') {
    closeStageDecisionModal();
    return;
  }
  const actions = decideStage(trip, decision, now);
  handleStageActions(trip, actions, { now, silent: true });
  closeStageDecisionModal();
  if (decision === 'pause') {
    await finalizePausedTrip(trip, now, 'Trajeto pausado');
  } else if (decision === 'finish') {
    await finalizeFinishedTrip(trip, now);
  } else {
    showToast('Nova etapa: aguardando o carro voltar a andar', 2800);
    updateModeUI();
    await writeTrip(trip);
  }
}

function reconcileTripAfterBackground(fix, now = Date.now()) {
  const trip = state.activeTrip;
  if (!trip || !trip.background) return;
  ensureStages(trip);
  const actions = reconcileBackground(trip, now, fix);
  handleStageActions(trip, actions, { now });
  if (trip.stageState === 'awaitingDecision') ensureStageDecisionPrompt(trip);
}

function stopsSummary(trip) {
  const s = stageSummary(trip, Date.now());
  return {
    stageCount: s.stageCount,
    count: s.stopCount,
    stoppedMs: s.stoppedMs,
    movingMs: s.movingMs,
    pausedMs: s.pausedMs,
    gapMs: s.gapMs,
  };
}

function stopReportKey(stop, index) {
  return stop?.id ? String(stop.id) : `stop-${index + 1}`;
}

function stopCoord(stop) {
  return Number.isFinite(stop?.lat) && Number.isFinite(stop?.lon) ? [stop.lat, stop.lon] : null;
}

function stopKindLabel(stop) {
  return stop?.kind === 'long' ? 'longa' : 'curta';
}

function stopResolutionLabel(stop) {
  if (!stop) return '';
  if (!stop.endedAt && !stop.resolution) return 'em andamento';
  switch (stop.resolution) {
    case 'moved': return 'retomada no mesmo trecho';
    case 'new_stage': return 'nova etapa';
    case 'paused': return 'pausada';
    case 'finished': return 'encerrou o trajeto';
    default: return '';
  }
}

function stopDurationMs(stop, now = Date.now()) {
  if (!stop) return 0;
  if (stop.endedAt) return Math.max(0, Number.isFinite(stop.durationMs) ? stop.durationMs : stop.endedAt - stop.startedAt);
  return Math.max(0, now - (stop.startedAt || now));
}

function stagesSectionHtml(trip) {
  const s = stopsSummary(trip);
  const { stages, stops, groups, loose } = stageStopGroups(trip);
  const now = Date.now();
  const stopNumber = new Map();
  stops.forEach((st, i) => stopNumber.set(st, i + 1));

  const renderStop = (st) => {
    const n = stopNumber.get(st) || 1;
    const key = stopReportKey(st, n - 1);
    const coord = stopCoord(st);
    const dur = stopDurationMs(st, now);
    const open = !st.endedAt;
    const res = stopResolutionLabel(st);
    return `<button class="stop-report-item" type="button" data-stop-id="${escapeHtml(key)}" aria-label="Parada ${n}, ${escapeHtml(stopKindLabel(st))}, ${escapeHtml(fmtDuration(dur))}${open ? ', em andamento' : ''}${coord ? ', toque para mostrar no mapa' : ', sem coordenadas'}">
        <span class="stop-report-pin ${st.kind === 'long' ? 'long' : 'micro'}" aria-hidden="true">${n}</span>
        <span class="stop-report-main">
          <span class="stop-report-title">Parada ${n} · ${escapeHtml(stopKindLabel(st))}${open ? ' · em andamento' : ''}</span>
          <span class="stop-report-sub">${escapeHtml(fmtShortClock(st.startedAt))} · ${escapeHtml(fmtDuration(dur))}${res ? ` · ${escapeHtml(res)}` : ''}${coord ? '' : ' · sem coordenadas'}</span>
        </span>
        <span class="stop-report-link" aria-hidden="true">${coord ? 'MAPA' : '—'}</span>
      </button>`;
  };

  const stageCards = stages.map((stage, idx) => {
    const stageKey = String(stage.id || idx + 1);
    const list = groups.get(stage.id) || [];
    const ended = Boolean(stage.endedAt);
    const dur = ended
      ? Math.max(0, Number.isFinite(stage.durationMs) ? stage.durationMs : stage.endedAt - stage.startedAt)
      : Math.max(0, now - (stage.startedAt || now));
    const dist = Number.isFinite(stage.distanceM) ? stage.distanceM : 0;
    const range = `${fmtShortClock(stage.startedAt)} → ${ended ? fmtShortClock(stage.endedAt) : 'agora'}`;
    const maxSpeed = Number.isFinite(stage.maxSpeedKmh) ? ` · máx ${fmt1(stage.maxSpeedKmh)} km/h` : '';
    const stopList = list.length
      ? list.map(renderStop).join('')
      : '<div class="field-hint stage-report-empty">Nenhuma parada neste trecho.</div>';
    return `<div class="stage-report-item" data-stage-item="${escapeHtml(stageKey)}">
        <button class="stage-report-head" type="button" data-stage-focus="${escapeHtml(stageKey)}" aria-label="Trecho ${stage.index || idx + 1}, ${escapeHtml(range)}, ${escapeHtml(fmtDistance(dist))}, ${escapeHtml(fmtDuration(dur))}, ${list.length} parada(s), toque para mostrar no mapa">
          <span class="stage-report-index">TRECHO ${stage.index || idx + 1}</span>
          <span class="stage-report-time">${escapeHtml(range)}</span>
          <span class="stage-report-metrics">${escapeHtml(fmtDistance(dist))} · ${escapeHtml(fmtDuration(dur))}${escapeHtml(maxSpeed)} · ${list.length} parada(s)</span>
        </button>
        <div class="stage-report-stops">${stopList}</div>
      </div>`;
  }).join('');

  const looseHtml = loose.length
    ? `<div class="stage-report-item stage-report-loose">
        <div class="stage-report-index">PARADAS SEM TRECHO</div>
        <div class="stage-report-stops">${loose.map(renderStop).join('')}</div>
      </div>`
    : '';

  const emptyHtml = !stages.length && !stops.length
    ? '<div class="field-hint">Nenhum trecho ou parada registrada.</div>'
    : (!stages.length ? '<div class="field-hint">Paradas registradas sem trechos identificados.</div>' : '');

  const extras = [];
  if (s.pausedMs > 0) extras.push(`<div class="detail-progress-row"><span>Pausado</span><b>${escapeHtml(fmtDuration(s.pausedMs))}</b></div>`);
  if (s.gapMs > 0) extras.push(`<div class="detail-progress-row"><span>Sem dados (segundo plano)</span><b>${escapeHtml(fmtDuration(s.gapMs))}</b></div>`);

  return `<div class="detail-section">
      <div class="detail-section-title">TRECHOS E PARADAS</div>
      <div class="detail-progress-row"><span>Trechos</span><b>${stages.length} trecho(s)</b></div>
      <div class="detail-progress-row"><span>Em movimento</span><b>${escapeHtml(fmtDuration(s.movingMs))}</b></div>
      <div class="detail-progress-row"><span>Parado</span><b>${escapeHtml(fmtDuration(s.stoppedMs))} · ${s.count} parada(s)</b></div>
      ${extras.join('')}
      ${emptyHtml}
      ${(stageCards || looseHtml) ? `<div class="stage-report-list">${stageCards}${looseHtml}</div>` : ''}
      ${(stages.length || stops.length) ? '<div class="field-hint">Toque em um trecho ou parada para destacar no mapa e abrir os detalhes.</div>' : ''}
    </div>`;
}

/* ---------- Falar a velocidade a cada X km/h ---------- */

let speakBand = null;
let speakLastAt = 0;

// Fala quando a velocidade cruza um múltiplo do intervalo (subindo ou descendo), com pausa mínima de 4 s.
function maybeSpeakSpeed(kmh) {
  const step = Number(state.settings.speakStepKmh) || 0;
  if (!state.settings.speakNumber || step <= 0 || state.testSpeed != null) return;
  const band = Math.floor(kmh / step);
  if (speakBand == null) { speakBand = band; return; }
  if (band === speakBand) return;
  const now = Date.now();
  if (now - speakLastAt < 4000) return;
  const value = band > speakBand ? band * step : (band + 1) * step;
  speakBand = band;
  speakLastAt = now;
  const volume = state.settings.volume;
  if (!state.settings.voice || volume <= 0) return;
  const text = `${value} quilômetros por hora`;
  muteMicFor(text.length * 90 + 600);
  audio.speak(text, { volume, interrupt: true });
}

function setupSpeakNumber() {
  const btn = el.speakNumBtn;
  if (!btn) return;
  const paint = () => {
    const on = state.settings.speakNumber;
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.textContent = on ? '🔊 Falando a velocidade' : '🔈 Falar velocidade';
  };
  btn.addEventListener('click', () => {
    state.settings.speakNumber = !state.settings.speakNumber;
    speakBand = null;
    if (state.settings.speakNumber && !(Number(state.settings.speakStepKmh) > 0)) {
      showToast('Defina o intervalo em Ajustes. Com zero, não fala.', 3600);
    }
    saveSettingsLocal(state.settings);
    paint();
  });
  paint();
}

/* ---------- Ajustes ---------- */

function checklistRowHtml(item, idx) {
  return `<div class="editor-row checklist-row" data-index="${idx}">
    <input type="text" data-field="label" maxlength="120" value="${escapeHtml(item.label)}" placeholder="Item do checklist" aria-label="Item do checklist">
    <button class="row-remove" type="button" data-remove="checklist" aria-label="Remover item">✕</button>
  </div>`;
}

function reminderRowHtml(item, idx) {
  return `<div class="editor-row reminder-row" data-index="${idx}">
    <input type="text" data-field="label" maxlength="120" value="${escapeHtml(item.label)}" placeholder="Lembrete" aria-label="Lembrete">
    <input type="number" data-field="afterMin" min="1" max="1440" step="1" value="${Math.round(item.afterMin)}" aria-label="Após minutos" title="Após (min)">
    <input type="number" data-field="repeatMin" min="0" max="1440" step="1" value="${Math.round(item.repeatMin)}" aria-label="Repetir a cada minutos" title="Repetir (min; 0 = uma vez)">
    <button class="row-remove" type="button" data-remove="reminder" aria-label="Remover lembrete">✕</button>
  </div>`;
}

function renderChecklistEditor(items) {
  el.checklistEditor.innerHTML = items.map(checklistRowHtml).join('') || '<div class="field-hint">Nenhum item. O checklist não será falado.</div>';
}

function renderReminderEditor(items) {
  const legend = '<div class="editor-legend"><span>Lembrete</span><span>Após (min)</span><span>Repetir (min)</span><span></span></div>';
  el.reminderEditor.innerHTML = legend + (items.map(reminderRowHtml).join('') || '<div class="field-hint">Nenhum lembrete configurado.</div>');
}

function collectChecklistEditor() {
  return [...el.checklistEditor.querySelectorAll('.editor-row')].map((row, i) => ({
    id: `chk-${Date.now()}-${i}`,
    label: row.querySelector('[data-field="label"]').value.trim(),
  }));
}

function collectReminderEditor() {
  return [...el.reminderEditor.querySelectorAll('.editor-row')].map((row, i) => ({
    id: `rem-${Date.now()}-${i}`,
    label: row.querySelector('[data-field="label"]').value.trim(),
    afterMin: clamp(Number(row.querySelector('[data-field="afterMin"]').value) || 60, 1, 1440),
    repeatMin: clamp(Number(row.querySelector('[data-field="repeatMin"]').value) || 0, 0, 1440),
  }));
}

function readChecklistEditor() {
  return collectChecklistEditor().filter((it) => it.label);
}

function readReminderEditor() {
  return collectReminderEditor().filter((it) => it.label);
}

function closeConfigPanel() {
  el.configPanel.classList.add('hidden');
  el.settingsBtn.setAttribute('aria-expanded', 'false');
}

function openSettingsSheet() {
  closeSheets();
  if (!el.dataPanel.classList.contains('hidden')) applyDataPanelOpen(false, false);
  const s = state.settings;
  el.plateInput.value = s.plate || '';
  el.dataPanelOpenCheck.checked = s.dataPanelOpen;
  el.gaugeMaxInput.value = String(s.gaugeMax);
  el.band1Input.value = String(s.colorBands.green);
  el.band2Input.value = String(s.colorBands.orange);
  el.band3Input.value = String(s.colorBands.magenta);
  el.soundCheck.checked = s.sound;
  el.voiceCheck.checked = s.voice;
  el.voiceCommandsCheck.checked = s.voiceCommands;
  renderVoiceEngineInfo();
  el.volumeRange.value = String(Math.round(s.volume * 100));
  el.speakStepInput.value = String(s.speakStepKmh);
  el.volumeValue.textContent = `${Math.round(s.volume * 100)}%`;
  el.overspeedInput.value = String(s.overspeedLimit);
  el.overspeedAlertCheck.checked = s.overspeedAlert;
  el.alwaysRedCheck.checked = s.alwaysRed;
  el.liveDefaultCheck.checked = s.liveDefault;
  el.skipVideoCheck.checked = s.skipVideoAuto;
  el.settingsError.classList.add('hidden');
  renderChecklistEditor(s.checklist);
  renderReminderEditor(s.reminders);
  el.storageInfo.textContent = 'Calculando armazenamento…';
  storageEstimate().then((est) => {
    if (!est) {
      el.storageInfo.textContent = 'Armazenamento local disponível.';
      return;
    }
    const used = est.usage ? (est.usage / 1024 / 1024).toFixed(1) : '0';
    const quota = est.quota ? (est.quota / 1024 / 1024).toFixed(0) : '—';
    el.storageInfo.textContent = `Armazenamento do aparelho: ${used} MB usados de ~${quota} MB disponíveis.`;
  }).catch(() => { el.storageInfo.textContent = ''; });
  el.configPanel.classList.remove('hidden');
  el.settingsBtn.setAttribute('aria-expanded', 'true');
}

function toggleConfigPanel() {
  if (el.configPanel.classList.contains('hidden')) openSettingsSheet();
  else closeConfigPanel();
}

function applySettings() {
  applyVisibility(state.settings.visibility, false);
  applySpeedFont(state.settings.speedFont);
  applyGaugeStyle(state.settings.gaugeStyle);
  buildTicks();
  refreshSpeedDisplay();
  updatePeakMarker();
  applyDataPanelOpen(state.settings.dataPanelOpen, false);
  if (!state.settings.voiceCommands) stopVoiceCommands();
  else if (state.activeTrip) startVoiceCommands();
  else startIdleVoice({ askPermission: true });
}

async function saveSettings() {
  // A placa é obrigatória: os ajustes não aceitam apagá-la nem uma placa fora do padrão.
  const plateTyped = el.plateInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!PLATE_RE.test(plateTyped)) {
    el.settingsError.textContent = 'Informe a placa do veículo (ex.: ABC1D23). Sem placa o VELOFF não é usado.';
    el.settingsError.classList.remove('hidden');
    return;
  }
  const volume = clamp(Number(el.volumeRange.value) / 100, 0, 1);
  const limit = clamp(Number(el.overspeedInput.value) || 0, 0, 400);
  const checklist = readChecklistEditor();
  const reminders = readReminderEditor();
  const next = {
    ...state.settings,
    plate: el.plateInput.value.toUpperCase().replace(/[^A-Z0-9]/g, ''),
    dataPanelOpen: el.dataPanelOpenCheck.checked,
    gaugeMax: clamp(Number(el.gaugeMaxInput.value) || 200, 120, 400),
    colorBands: {
      green: Number(el.band1Input.value),
      orange: Number(el.band2Input.value),
      magenta: Number(el.band3Input.value),
    },
    sound: el.soundCheck.checked,
    voice: el.voiceCheck.checked,
    voiceCommands: el.voiceCommandsCheck.checked,
    speakStepKmh: clamp(Number(el.speakStepInput.value) || 0, 0, 100),
    volume,
    overspeedLimit: limit,
    overspeedAlert: el.overspeedAlertCheck.checked,
    alwaysRed: el.alwaysRedCheck.checked,
    checklist,
    reminders,
    liveDefault: el.liveDefaultCheck.checked,
    skipVideoAuto: el.skipVideoCheck.checked,
  };
  const previous = state.settings;
  state.settings = normalizeSettings(next);
  if (!saveSettingsLocal(state.settings)) {
    el.settingsError.textContent = 'Não consegui salvar os ajustes neste aparelho.';
    el.settingsError.classList.remove('hidden');
    return;
  }
  applySettings();
  closeConfigPanel();
  syncVehicle(true);
  setLastAction('Desfazer os ajustes salvos?', () => {
    state.settings = previous;
    saveSettingsLocal(previous);
    applySettings();
    syncVehicle(true);
    showToast('Ajustes anteriores de volta');
  });
  showToast('Configuração salva');
}

function setOpenvibeStatus(text, ok = false) {
  if (!el.openvibeStatus) return;
  el.openvibeStatus.textContent = text;
  el.openvibeStatus.style.color = ok ? 'var(--ok)' : '';
}

// Valida a chave colada e preenche o endereço de envio com o canal dela.
async function saveOpenvibeKey(token) {
  setOpenvibeStatus('Verificando chave…');
  try {
    await apiAuth('/api/device/openvibe', { method: 'PUT', body: { token } });
    setOpenvibeStatus('Chave válida. Buscando o canal…');
    await loadWhipFromServer(true);
  } catch (err) {
    setOpenvibeStatus(err.message || 'Não consegui validar a chave agora');
  }
}

// Atualiza o endereço de envio a partir do servidor. Devolve true se conseguiu.
// Mostra o retorno da OpenVibe na tela (diagnóstico). A chave do endereço WHIP fica mascarada.
function maskWhipKey(text) {
  return String(text ?? '').replace(/whip\/[^\s"/?]+/g, (m) => `whip/…${m.slice(-4)}`);
}
function showOpenvibeReply(obj) {
  const text = maskWhipKey(JSON.stringify(obj, null, 2));
  // Não mostra mais na tela: só guarda no servidor (sem chave) para diagnóstico. Melhor esforço.
  if (navigator.onLine) apiAuth('/api/device/diag', { method: 'PUT', body: { reply: text } }).catch(() => {});
}

// Ao clicar em transmitir: consulta a OpenVibe de novo (sem usar o endereço guardado) e mostra a resposta.
async function fetchWhipFresh() {
  try {
    const r = await apiAuth('/api/device/whip');
    if (el.whipUrlInput) el.whipUrlInput.value = r.whipUrl;
    localStorage.setItem(WHIP_URL_KEY, r.whipUrl);
    showOpenvibeReply({ etapa: 'canal', titulo: r.title, canais_na_conta: r.streams, limite: r.limit, endereco_envio: r.whipUrl });
    return true;
  } catch (err) {
    showOpenvibeReply({ etapa: 'canal', erro: err.message || 'falha' });
    return loadWhipFromServerQuiet();
  }
}

async function loadWhipFromServerQuiet() {
  // Já tem endereço salvo (validado antes): usa direto, sem depender da internet.
  if (el.whipUrlInput?.value.trim()) return true;
  try {
    const r = await apiAuth('/api/device/whip');
    if (el.whipUrlInput) el.whipUrlInput.value = r.whipUrl;
    localStorage.setItem(WHIP_URL_KEY, r.whipUrl);
    return true;
  } catch (err) {
    // Sem internet ou sem chave: usa o último endereço salvo, se existir.
    if (el.whipUrlInput?.value.trim()) return true;
    setWhipStatus(err.message || 'Canal indisponível. Confira a placa e a chave nas configurações.');
    return false;
  }
}

// Busca o endereço de envio do canal (silencioso na abertura do app).
async function loadWhipFromServer(verbose = false) {
  try {
    const r = await apiAuth('/api/device/whip');
    if (el.whipUrlInput) el.whipUrlInput.value = r.whipUrl;
    localStorage.setItem(WHIP_URL_KEY, r.whipUrl);
    setOpenvibeStatus(`Canal pronto: ${r.title || 'transmissão'} (${r.streams} canal(is) na conta)`, true);
  } catch (err) {
    if (verbose) setOpenvibeStatus(err.message || 'Canal indisponível');
  }
}

// Versão publicada ao lado do nome (build.json gravado pelo deploy). Sem o arquivo: dev.
// Também liga os botões SOBRE, versão e histórico (history.json, gerado pelo deploy a partir do git).
let buildInfo = null;

async function loadBuildTag() {
  const tag = document.getElementById('buildTag');
  try {
    const r = await fetch(`${APP_BASE}/build.json`, { cache: 'no-store' });
    buildInfo = r.ok ? await r.json() : null;
  } catch {
    buildInfo = null;
  }
  const label = buildInfo ? `v${buildInfo.version ?? ''} · ${buildInfo.commit}${buildInfo.uncommitted ? '*' : ''}` : 'dev';
  if (tag) {
    tag.textContent = buildInfo ? `v${buildInfo.version ?? ''}` : 'dev';
    tag.title = buildInfo ? `${label} · publicado em ${buildInfo.deployedAt}` : 'Ambiente de desenvolvimento';
  }
  const aboutVersion = document.getElementById('aboutVersion');
  if (aboutVersion) aboutVersion.textContent = label;
  const aboutDeployed = document.getElementById('aboutDeployed');
  if (aboutDeployed) aboutDeployed.textContent = buildInfo ? `Publicado em ${buildInfo.deployedAt}` : '';
  wireAboutButtons();
}

let aboutWired = false;
function wireAboutButtons() {
  if (aboutWired) return;
  aboutWired = true;
  const open = (id) => openSheet(id);
  document.getElementById('aboutBtn')?.addEventListener('click', () => open('aboutSheet'));
  document.getElementById('buildTag')?.addEventListener('click', () => openHistory());
  document.getElementById('aboutVersionBtn')?.addEventListener('click', () => openHistory());
  document.getElementById('destInfoBtn')?.addEventListener('click', () => open('destinoInfoSheet'));
  document.getElementById('destInfoBackBtn')?.addEventListener('click', () => open('startSheet'));
}

// Histórico vem do history.json (um item por commit). Carrega na primeira vez e reutiliza.
let historyLoaded = false;
async function openHistory() {
  openSheet('historySheet');
  if (historyLoaded) return;
  const status = document.getElementById('historyStatus');
  const list = document.getElementById('historyList');
  try {
    const r = await fetch(`${APP_BASE}/history.json`, { cache: 'no-store' });
    if (!r.ok) throw new Error('indisponível');
    const items = await r.json();
    historyLoaded = true;
    status.textContent = `${items.length} versões publicadas.`;
    list.innerHTML = items.map((it) => `
      <li class="history-item">
        <div class="history-head">
          <b>v${escapeHtml(String(it.version))}</b>
          <span>${escapeHtml(fmtHistoryDate(it.date))}</span>
          <code>${escapeHtml(it.hash || '')}</code>
        </div>
        <div class="history-subject">${escapeHtml(it.subject || '')}</div>
        ${it.body ? `<div class="history-body">${escapeHtml(it.body)}</div>` : ''}
      </li>`).join('');
  } catch {
    status.textContent = 'Não consegui carregar o histórico agora. Tente de novo em instantes.';
  }
}

function fmtHistoryDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso || '';
  return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

// Mostra ou esconde a barra de brilho (botão ☀ no topo). Começa escondida.
function applyBrightnessShown(show, persist = true) {
  if (!el.visibilityRail) return;
  el.visibilityRail.classList.toggle('hidden', !show);
  el.brightnessToggle?.setAttribute('aria-pressed', show ? 'true' : 'false');
  if (persist) {
    state.settings.brightnessShown = show;
    saveSettingsLocal(state.settings);
  }
}

// Ícone de carro: verde = placa cadastrada no sistema, vermelho = não cadastrada.
const VEHICLE_KEY = 'veloff.vehicle.state';
function readVehicleCache() {
  try { return JSON.parse(localStorage.getItem(VEHICLE_KEY)) || null; } catch { return null; }
}
function setCarStatus(registered) {
  if (!el.carStatus) return;
  el.carStatus.classList.toggle('car-ok', registered === true);
  el.carStatus.classList.toggle('car-off', registered !== true);
}

// Placa Brasil: antiga (AAA1234) ou Mercosul (AAA1B23). Sem placa válida o app não é usado.
const PLATE_RE = /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/;

// Primeiro uso (ou sem placa salva): não fecha até a placa ser informada e válida.
function showPlateGate(onDone) {
  document.getElementById('plateGateRoot')?.remove();
  const root = document.createElement('div');
  root.id = 'plateGateRoot';
  root.className = 'welcome-root';
  root.innerHTML = `
    <div class="welcome-card" role="dialog" aria-modal="true" aria-labelledby="plateGateTitle">
      <div class="welcome-scroll">
        <div class="welcome-kicker">PRIMEIRO PASSO</div>
        <h2 id="plateGateTitle" class="welcome-title">Qual é a placa do veículo?</h2>
        <p class="welcome-lead">A placa liga este aparelho ao veículo. Os trajetos, os destinos e as gravações ficam guardados pela placa, e o painel de veículos encontra o carro por ela.</p>
        <label class="plate-gate-label" for="plateGateInput">Placa</label>
        <input id="plateGateInput" class="plate-gate-input" type="text" autocomplete="off" autocapitalize="characters" maxlength="8" placeholder="ABC1D23">
        <p id="plateGateError" class="plate-gate-error" role="alert" hidden></p>
        <p class="welcome-note">Sem a placa o VELOFF não é usado. Você pode trocar a placa depois nos ajustes.</p>
      </div>
      <div class="welcome-actions">
        <button type="button" class="welcome-go btn-primary" disabled>Continuar</button>
      </div>
    </div>`;
  document.body.appendChild(root);
  const input = root.querySelector('#plateGateInput');
  const go = root.querySelector('.welcome-go');
  const err = root.querySelector('#plateGateError');
  const normalize = () => input.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  input.addEventListener('input', () => {
    input.value = normalize();
    go.disabled = !PLATE_RE.test(input.value);
    err.hidden = true;
  });
  go.addEventListener('click', () => {
    const plate = normalize();
    if (!PLATE_RE.test(plate)) {
      err.textContent = 'Confira a placa. Ex.: ABC1D23 ou ABC1234.';
      err.hidden = false;
      return;
    }
    state.settings = normalizeSettings({ ...state.settings, plate });
    if (!saveSettingsLocal(state.settings)) {
      err.textContent = 'Não consegui salvar a placa neste aparelho.';
      err.hidden = false;
      return;
    }
    el.plateInput.value = plate;
    syncVehicle(true);
    root.remove();
    onDone?.();
  });
  input.focus();
}

/* ---------- Gravação automática por veículo (fase 3) ---------- */
// Modo definido no painel admin para a placa. 'destino' é o padrão (só com destino iniciado).
// Fica em cache para valer sem internet.
const RECORD_CFG_KEY = 'veloff.record.config';
let recordConfig = (() => {
  const base = { recordMode: 'destino', recordStartKmh: 5 };
  try { return { ...base, ...(JSON.parse(localStorage.getItem(RECORD_CFG_KEY)) || {}) }; } catch { return base; }
})();

async function refreshRecordConfig() {
  if (!navigator.onLine) return;
  try {
    const c = await apiAuth('/api/device/config');
    recordConfig = { recordMode: c.recordMode || 'destino', recordStartKmh: Number(c.recordStartKmh) || 5 };
    localStorage.setItem(RECORD_CFG_KEY, JSON.stringify(recordConfig));
  } catch { /* sem placa ou sem internet: mantém o último valor */ }
}

let autoRecordAt = 0;
// 'sempre' liga a transmissão com o GPS; 'velocidade' liga ao passar do limite. Tenta no máximo uma vez por minuto.
// 'destino' e 'desligada' não mexem na transmissão.
function maybeAutoRecord(kmh) {
  const { recordMode, recordStartKmh } = recordConfig;
  if (recordMode === 'destino' || recordMode === 'desligada') return;
  if (recordMode === 'velocidade' && kmh <= recordStartKmh) return;
  if (state.whip.phase !== 'idle' && state.whip.phase !== 'error') return;
  if (Date.now() - autoRecordAt < 60000) return;
  autoRecordAt = Date.now();
  fetchWhipFresh().then((ok) => { if (ok) startWhipBroadcast(); });
}

// Checa a placa no servidor só quando muda, ao salvar (force) ou ao voltar a conexão.
// Fora disso usa o último resultado guardado no aparelho, funcionando offline.
function syncVehicle(force = false) {
  const plate = state.settings.plate || '';
  const cache = readVehicleCache();
  const cachedOk = !!cache && cache.plate === plate && cache.registered === true;
  if (!force && cache && cache.plate === plate) {
    setCarStatus(cachedOk);
    return Promise.resolve();
  }
  if (!navigator.onLine) {
    setCarStatus(cachedOk);
    return Promise.resolve();
  }
  return apiAuth('/api/device/vehicle', { method: 'PUT', body: { plate: plate || null } })
    .then((r) => {
      const registered = r.registered === true;
      localStorage.setItem(VEHICLE_KEY, JSON.stringify({ plate, registered, checkedAt: Date.now() }));
      setCarStatus(registered);
    })
    .catch(() => setCarStatus(cachedOk));
}

function bindSettingsEditor() {
  el.addChecklistBtn.addEventListener('click', () => {
    const items = collectChecklistEditor();
    items.push({ id: `chk-${Date.now()}`, label: '' });
    renderChecklistEditor(items);
    const rows = el.checklistEditor.querySelectorAll('.editor-row');
    rows[rows.length - 1]?.querySelector('input')?.focus();
  });
  el.addReminderBtn.addEventListener('click', () => {
    const items = collectReminderEditor();
    items.push({ id: `rem-${Date.now()}`, label: '', afterMin: 60, repeatMin: 0 });
    renderReminderEditor(items);
    const rows = el.reminderEditor.querySelectorAll('.editor-row');
    rows[rows.length - 1]?.querySelector('input')?.focus();
  });
  el.checklistEditor.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-remove="checklist"]');
    if (!btn) return;
    const idx = Number(btn.closest('.editor-row')?.dataset.index);
    const items = collectChecklistEditor().filter((_, i) => i !== idx);
    renderChecklistEditor(items);
  });
  el.reminderEditor.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-remove="reminder"]');
    if (!btn) return;
    const idx = Number(btn.closest('.editor-row')?.dataset.index);
    const items = collectReminderEditor().filter((_, i) => i !== idx);
    renderReminderEditor(items);
  });
  el.volumeRange.addEventListener('input', () => {
    el.volumeValue.textContent = `${el.volumeRange.value}%`;
  });
  el.testVoiceBtn.addEventListener('click', async () => {
    await audio.unlock();
    const vol = clamp(Number(el.volumeRange.value) / 100, 0, 1);
    if (el.soundCheck.checked) audio.chime('reminder', vol);
    if (el.voiceCheck.checked) audio.speak('Teste de voz do VELOFF. Tudo pronto para a viagem.', { volume: vol, interrupt: true });
    showToast('Testando áudio');
  });
}

/* ---------- Histórico e detalhe ---------- */

function getStatusInfo(trip) {
  const active = state.activeTrip?.id === trip.id;
  if (active && trip.status === 'active') return { label: 'Em andamento', cls: 'live' };
  if (trip.status === 'paused' || (active && trip.status === 'paused')) return { label: 'Pausado', cls: 'pending' };
  return { label: 'Finalizado', cls: '' };
}

async function refreshHistoryList() {
  const local = await getAllTrips();
  const map = new Map(local.map((t) => [t.id, { ...t }]));
  if (navigator.onLine) {
    try {
      const remote = await fetchRemoteTrips();
      for (const rt of remote.trips || []) {
        if (!map.has(rt.id)) map.set(rt.id, { ...rt, _remoteOnly: true });
      }
    } catch { /* offline ou servidor fora */ }
  }
  const chunks = await getUnsentChunks();
  const pendingByTrip = new Map();
  const blockedByTrip = new Map();
  for (const c of chunks) {
    pendingByTrip.set(c.tripId, (pendingByTrip.get(c.tripId) || 0) + 1);
    if (c.blocked) blockedByTrip.set(c.tripId, (blockedByTrip.get(c.tripId) || 0) + 1);
  }
  state.historyTrips = [...map.values()]
    .map((t) => ({
      ...t,
      _pending: pendingByTrip.get(t.id) || 0,
      _blocked: blockedByTrip.get(t.id) || 0,
    }))
    .sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0));
  if (state.historyView === 'list') renderHistoryList();
}

function renderHistoryList() {
  clearDetailMap();
  state.historyView = 'list';
  state.detailData = null;
  el.historyTitle.textContent = 'Trajetos';
  const trips = state.historyTrips;
  const pendingTotal = trips.reduce((sum, t) => sum + (t._pending || 0), 0);
  const toolbar = `<div class="history-toolbar">
    <span>${trips.length} trajeto(s)${pendingTotal ? ` · ${pendingTotal} bloco(s) aguardando envio` : ''}</span>
    <span>${state.netOnline ? 'Servidor disponível' : 'Somente dados locais'}</span>
    <span>Hoje: ${fmt1(kmToday() / 1000)} km · sem trajeto: ${fmt1(freeTodayM() / 1000)} km</span>
    <span class="gallery-links">
      <button class="mini-btn" type="button" data-gallery="trip">🗺 Galeria do trajeto</button>
      <button class="mini-btn" type="button" data-gallery="photos">📸 Galeria de fotos</button>
    </span>
  </div>`;
  if (!trips.length) {
    el.historyBody.innerHTML = `${toolbar}<div class="empty-state">Nenhum trajeto registrado ainda.<br>Toque no número da velocidade para iniciar o primeiro.</div>`;
    return;
  }
  const cards = trips.map((trip) => {
    const info = getStatusInfo(trip);
    const avg = tripAvg(trip);
    const badges = [
      `<span class="badge ${info.cls}">${escapeHtml(info.label.toUpperCase())}</span>`,
    ];
    if (trip._remoteOnly) badges.push('<span class="badge">NO SERVIDOR</span>');
    if (trip._blocked > 0) badges.push(`<span class="badge error">ERRO AO ENVIAR</span>`);
    else if (trip._pending > 0) badges.push(`<span class="badge pending">${trip._pending} PENDENTE(S)</span>`);
    else if (!trip._remoteOnly) badges.push('<span class="badge synced">SINCRONIZADO</span>');
    if (shareIsActive(trip)) badges.push('<span class="badge live">AO VIVO</span>');
    return `<div class="trip-item">
      <button class="trip-card" type="button" data-trip-id="${escapeHtml(trip.id)}">
        <div class="trip-card-top">
          <div><div class="trip-card-name">${escapeHtml(trip.name || 'Trajeto')}</div>
          <div class="trip-card-date">${escapeHtml(fmtDateTime(trip.startedAt))}${trip.endedAt ? ` → ${escapeHtml(fmtShortClock(trip.endedAt))}` : ''}</div></div>
        </div>
        <div class="trip-card-metrics">
          <span>${escapeHtml(fmtDistance(trip.distanceM || 0))}</span>
          <span>${escapeHtml(fmtDuration(tripElapsed(trip)))}</span>
          <span>${escapeHtml(fmt1(avg))} km/h média</span>
          <span>máx ${escapeHtml(fmt1(trip.maxSpeedKmh || 0))} km/h</span>
        </div>
        <div class="trip-card-badges">${badges.join('')}</div>
      </button>
      <button class="trip-delete" type="button" data-delete-trip="${escapeHtml(trip.id)}" title="Excluir trajeto" aria-label="Excluir trajeto ${escapeHtml(trip.name || '')}">
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6"/></svg>
      </button>
    </div>`;
  }).join('');
  el.historyBody.innerHTML = `<div class="history-inner">${toolbar}${cards}</div>`;
}

async function loadDetailData(id) {
  if (state.activeTrip?.id === id) {
    return {
      trip: stripRuntime(state.activeTrip),
      points: state.activePoints.slice(),
      events: state.activeEvents.slice(),
      isActive: true,
      remoteOnly: false,
    };
  }
  const local = await getTrip(id);
  if (local) {
    const { points, events } = await getTripData(id);
    return { trip: { ...local }, points, events, isActive: false, remoteOnly: false };
  }
  const remote = await fetchRemoteTrip(id);
  const trip = { ...remote };
  if (remote.activeShare) {
    trip.shareToken = remote.activeShare.token;
    trip.shareExpiresAt = remote.activeShare.expiresAt;
  }
  return { trip, points: remote.points || [], events: remote.events || [], isActive: false, remoteOnly: true };
}

async function openHistoryDetail(id) {
  state.historyView = 'detail';
  state.historyTripId = id;
  el.historyTitle.textContent = 'Trajeto';
  el.historyBody.innerHTML = '<div class="history-inner"><div class="empty-state">Carregando trajeto…</div></div>';
  try {
    const data = await loadDetailData(id);
    if (state.historyView !== 'detail' || state.historyTripId !== id) return;
    state.detailData = data;
    renderHistoryDetail(data);
    initDetailMap(data);
  } catch (err) {
    if (state.historyView !== 'detail' || state.historyTripId !== id) return;
    el.historyBody.innerHTML = `<div class="history-inner"><div class="empty-state">Não consegui abrir este trajeto.<br>${escapeHtml(err.message || '')}</div></div>`;
  }
}

function eventDescription(ev) {
  const d = ev.data || {};
  switch (ev.type) {
    case 'trip_started': return `Trajeto iniciado${d.destination ? ` · destino ${d.destination}` : ''}`;
    case 'trip_paused': return 'Trajeto pausado';
    case 'trip_resumed': return 'Trajeto retomado';
    case 'trip_finished': return 'Trajeto finalizado';
    case 'city_enter': return `Entrou em ${d.city || 'nova localidade'}${d.state ? `, ${d.state}` : ''}${d.from ? ` (vindo de ${d.from})` : ''}`;
    case 'reminder_due': return `Lembrete: ${d.label || 'aviso'}`;
    case 'speed_alert': return `Excesso de velocidade: ${d.speedKmh ?? '—'} km/h (limite ${d.limit ?? '—'})`;
    case 'mark': return `Ponto manual${d.note ? `: ${d.note}` : ''}`;
    case 'mark_removed': return 'Ponto apagado';
    case 'photo': return `Foto ${d.facing === 'user' ? 'frontal' : 'traseira'}`;
    case 'stage_started': return `Trecho ${d.index ?? ''} iniciado`;
    case 'stage_ended': return `Trecho ${d.index ?? ''} encerrado${Number.isFinite(d.durationMs) ? ` · ${fmtDuration(d.durationMs)}` : ''}`;
    case 'stop_started': return `Parada ${d.index ?? ''} iniciada`;
    case 'stop_ended': {
      const kind = d.kind === 'long' ? 'longa' : 'curta';
      const res = d.resolution === 'new_stage' ? 'nova etapa'
        : d.resolution === 'paused' ? 'pausada'
          : d.resolution === 'finished' ? 'encerrou o trajeto'
            : d.resolution === 'moved' ? 'retomada no mesmo trecho' : '';
      return `Parada ${d.index ?? ''} ${kind} encerrada${Number.isFinite(d.durationMs) ? ` · ${fmtDuration(d.durationMs)}` : ''}${res ? ` · ${res}` : ''}`;
    }
    case 'stop_tolerance_expired': return `Tolerância de 30 s esgotada na parada ${d.index ?? ''}`;
    case 'decision_prompted': return `Decisão solicitada na parada ${d.index ?? ''}`;
    case 'gap_detected': return `Sem dados${Number.isFinite(d.durationMs) ? ` por ${fmtDuration(d.durationMs)}` : ''}`;
    case 'background_moving': return 'Movimento detectado em segundo plano';
    case 'stage_new': return `Nova etapa${d.index ? ` ${d.index}` : ''}${d.auto ? ' (automática)' : ''}`;
    default: return ev.type;
  }
}

function tripTxtFromData(trip, points, events) {
  const records = [
    ...points.map((p) => ({
      type: 'point', seq: p.seq, t: p.t, lat: p.lat, lon: p.lon, alt: p.alt ?? null,
      acc: p.acc ?? null, kmh: p.kmh ?? null, heading: p.heading ?? null, mark: p.mark === true,
    })),
    ...events.map((e) => ({
      type: 'event', seq: e.seq, t: e.t, eventType: e.type, data: e.data ?? null,
    })),
  ].sort((a, b) => a.seq - b.seq);
  return `${tripTxtHeader(trip)}\n${records.map((r) => JSON.stringify(r)).join('\n')}\n`;
}

function shareActiveHtml(trip) {
  if (!shareIsActive(trip)) return '';
  const url = shareUrl(trip.shareToken);
  return `<div class="detail-share">
    <input id="detailShareInput" type="text" readonly value="${escapeHtml(url)}" aria-label="Link ao vivo">
    <button class="mini-btn" type="button" data-action="copy-share">Copiar</button>
    <a class="mini-btn" href="${escapeHtml(url)}" target="_blank" rel="noopener">Abrir</a>
    <button class="mini-btn danger" type="button" data-action="revoke-share">Cancelar link</button>
  </div>`;
}

function renderHistoryDetail(data) {
  state.historyView = 'detail';
  const trip = data.trip;
  const points = data.points || [];
  const events = data.events || [];
  el.historyTitle.textContent = trip.name || 'Trajeto';
  const info = getStatusInfo(trip);
  const elapsed = tripElapsed(trip);
  const avg = tripAvg(trip);
  const shareBlock = shareIsActive(trip)
    ? shareActiveHtml(trip)
    : `<div class="field-hint">${trip.wantShare ? 'O link será criado quando houver internet.' : 'Compartilhe uma página com mapa, velocidade, progresso e replay.'}</div>
       <div class="detail-share">
         <select id="detailShareHours" class="mini-btn" aria-label="Duração do link">
           <option value="24">24 h</option><option value="72" selected>72 h</option>
           <option value="168">7 dias</option><option value="720">30 dias</option>
         </select>
         <button class="mini-btn" type="button" data-action="create-share">Gerar link ao vivo</button>
       </div>`;
  const prog = progressText(trip);
  const progressSection = trip.destinationName ? `<div class="detail-section">
      <div class="detail-section-title">DESTINO E PROGRESSO</div>
      <div class="detail-progress-row"><span>${escapeHtml(prog.label)}</span><b>${prog.hasProgress ? `${prog.pct}%` : ''}</b></div>
      ${prog.hasProgress ? `<div class="progress-track"><div class="progress-bar" style="width:${prog.pct}%"></div></div>
        <div class="detail-progress-row"><span>Restam ${escapeHtml(fmtDistance(trip.remainingM || 0))}</span><span>Chegada estimada ~${escapeHtml(Number.isFinite(trip.etaS) ? fmtEta(trip.etaS) : '—')}</span></div>` : ''}
    </div>` : '';
  const cities = [...new Set([
    ...(trip.cityVisits || []).map((c) => c.name),
    ...events.filter((e) => e.type === 'city_enter').map((e) => e.data?.city),
  ].filter(Boolean))];
  const cfg = trip.settings || {};
  const remLines = [
    ...(cfg.checklist || []).map((c) => `Checklist: ${c.label}`),
    ...(cfg.reminders || []).map((r) => `${r.label}: após ${r.afterMin} min${r.repeatMin > 0 ? `, repetir a cada ${r.repeatMin} min` : ''}`),
  ];
  const timeline = events.length
    ? events.map((ev) => `<div class="timeline-item"><time>${escapeHtml(fmtShortClock(ev.t))}</time><span>${escapeHtml(eventDescription(ev))}</span></div>`).join('')
    : '<div class="field-hint">Sem eventos registrados.</div>';
  el.historyBody.innerHTML = `<div class="history-inner">
    <div class="detail-head">
      <div>
        <h2 class="detail-title">${escapeHtml(trip.name || 'Trajeto')}</h2>
        <div class="detail-sub">${escapeHtml(fmtDateTime(trip.startedAt))}${trip.endedAt ? ` → ${escapeHtml(fmtDateTime(trip.endedAt))}` : ''} · ${escapeHtml(info.label)}${data.remoteOnly ? ' · somente servidor' : ''}</div>
      </div>
      <div class="detail-actions">
        <button class="mini-btn" type="button" data-gallery="trip" data-gallery-trip="${escapeHtml(trip.id)}">🗺 Galeria</button>
        <button class="mini-btn" type="button" data-action="export-csv">Exportar CSV</button>
        <button class="mini-btn" type="button" data-action="export-txt">Exportar TXT</button>
        ${data.isActive ? '' : '<button class="mini-btn danger" type="button" data-action="delete-trip">Excluir</button>'}
      </div>
    </div>
    <div class="detail-map-wrap">
      <div id="detailMap" class="detail-map"></div>
      <button class="mini-btn detail-map-reset hidden" type="button" data-action="map-reset">Trajeto todo</button>
    </div>
    ${progressSection}
    <div class="detail-section">
      <div class="detail-section-title">RESUMO</div>
      <div class="detail-stats">
        <div class="detail-stat"><small>Distância</small><b>${escapeHtml(fmtDistance(trip.distanceM || 0))}</b></div>
        <div class="detail-stat"><small>Duração</small><b>${escapeHtml(fmtDuration(elapsed))}</b></div>
        <div class="detail-stat"><small>Trechos</small><b>${escapeHtml(String((trip.stages || []).length))}</b></div>
        <div class="detail-stat"><small>Paradas</small><b>${escapeHtml(String((trip.stops || []).length))}</b></div>
        <div class="detail-stat"><small>Média</small><b>${escapeHtml(fmt1(avg))} km/h</b></div>
        <div class="detail-stat"><small>Máxima</small><b>${escapeHtml(fmt1(trip.maxSpeedKmh || 0))} km/h</b></div>
        <div class="detail-stat"><small>Em movimento</small><b>${escapeHtml(fmtDuration(trip.movingMs || 0))}</b></div>
        <div class="detail-stat"><small>Pontos GPS</small><b>${escapeHtml(fmtInt(points.length))}</b></div>
        <div class="detail-stat"><small>Cidades</small><b>${cities.length ? escapeHtml(cities.join(', ')) : '—'}</b></div>
        <div class="detail-stat"><small>Provedor da rota</small><b>${escapeHtml(trip.route?.provider || '—')}</b></div>
      </div>
    </div>
    <div class="detail-section">
      <div class="detail-section-title">AO VIVO</div>
      ${shareBlock}
    </div>
    ${remLines.length ? `<div class="detail-section"><div class="detail-section-title">CHECKLIST E LEMBRETES</div>${remLines.map((l) => `<div class="field-hint">${escapeHtml(l)}</div>`).join('')}</div>` : ''}
    ${stagesSectionHtml(trip)}
    <div id="detailPhotos" class="detail-section hidden"></div>
    <div class="detail-section">
      <div class="detail-section-title">LINHA DO TEMPO</div>
      <div class="timeline">${timeline}</div>
    </div>
  </div>`;
  fillDetailPhotos(trip.id).catch(() => {});
}

/* ---------- Fotos: galeria e fotos do trajeto ---------- */

let galleryUrls = [];

function releaseGalleryUrls() {
  galleryUrls.forEach((url) => URL.revokeObjectURL(url));
  galleryUrls = [];
}

function thumbUrl(photo) {
  const url = URL.createObjectURL(photo.thumb);
  galleryUrls.push(url);
  return url;
}

function photoCardsHtml(photos) {
  releaseGalleryUrls();
  return `<div class="photo-grid">${photos.map((p) => {
    const url = thumbUrl(p);
    const id = escapeHtml(p.id);
    const place = p.lat == null
      ? '<span>Sem localização</span>'
      : `<a href="https://www.google.com/maps?q=${p.lat},${p.lon}" target="_blank" rel="noopener">${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}</a>`;
    return `<figure class="photo-item">
      <button type="button" data-photo-open="${id}" aria-label="Abrir foto"><img src="${url}" alt="Foto ${PHOTO_LABEL[p.facing].toLowerCase()}" loading="lazy"></button>
      <figcaption>
        <b>${PHOTO_LABEL[p.facing]} · ${escapeHtml(fmtDateTime(p.t))}</b>
        <span>${escapeHtml(p.tripId ? p.tripName || 'Trajeto' : 'Sem trajeto')}</span>
        ${p.place ? `<span>${escapeHtml(p.place)}</span>` : ''}
        ${place}
        <span class="photo-item-actions">
          <button class="mini-btn" type="button" data-photo-save="${id}">Baixar</button>
          <button class="mini-btn danger" type="button" data-photo-delete="${id}">Excluir</button>
        </span>
      </figcaption>
    </figure>`;
  }).join('')}</div>`;
}

function galleryTabsHtml(current) {
  const tab = (id, label) => `<button class="mini-btn" type="button" data-gallery="${id}" aria-pressed="${id === current}">${label}</button>`;
  return `<div class="gallery-tabs">${tab('trip', '🗺 Por trajeto')}${tab('photos', '📸 Fotos')}</div>`;
}

async function renderPhotosView() {
  state.historyView = 'photos';
  el.historyTitle.textContent = 'Galeria de fotos';
  const photos = await getAllPhotos();
  if (state.historyView !== 'photos') return;
  clearDetailMap();
  const body = photos.length
    ? `<div class="history-toolbar"><span>${photos.length} foto(s), só neste aparelho. Toque na foto para ver o trajeto e o local.</span></div>${photoCardsHtml(photos)}`
    : '<div class="empty-state">Nenhuma foto ainda.<br>Diga FOTO ou use Foto no menu.</div>';
  el.historyBody.innerHTML = `<div class="history-inner">${galleryTabsHtml('photos')}${body}</div>`;
}

// Registros do trajeto em ordem: as duas fotos de um mesmo comando viram um item só; pontos marcados entram junto.
function tripGalleryItems(photos, events) {
  const marks = events.filter((ev) => ev.type === 'mark').map((ev) => ({
    kind: 'mark', markId: ev.data?.markId, t: ev.t, photos: [], note: ev.data?.note || '',
    coord: Number.isFinite(ev.data?.lat) && Number.isFinite(ev.data?.lon) ? [ev.data.lat, ev.data.lon] : null,
  }));
  const shots = new Map();
  for (const p of photos) {
    // Foto tirada ao descrever um ponto aparece dentro dele.
    const mark = p.markId && marks.find((m) => m.markId === p.markId);
    const item = mark || shots.get(p.shotId) || { kind: 'photo', t: p.t, photos: [] };
    item.photos.push(p);
    item.place ||= p.place;
    if (mark) continue;
    item.t = Math.min(item.t, p.t);
    if (p.lat != null) item.coord = [p.lat, p.lon];
    shots.set(p.shotId, item);
  }
  const items = [...shots.values(), ...marks];
  for (const item of items) item.photos.sort((a, b) => a.t - b.t);
  return items.sort((a, b) => a.t - b.t);
}

async function renderTripGallery(tripId = null) {
  state.historyView = 'tripGallery';
  el.historyTitle.textContent = 'Galeria do trajeto';
  const allPhotos = await getAllPhotos();
  if (!state.historyTrips.length) await refreshHistoryList().catch(() => {});
  if (state.historyView !== 'tripGallery') return;
  const counts = new Map();
  for (const p of allPhotos) if (p.tripId) counts.set(p.tripId, (counts.get(p.tripId) || 0) + 1);
  const trips = state.historyTrips;
  const id = tripId || (trips.find((t) => counts.has(t.id)) || trips[0])?.id;
  clearDetailMap();
  releaseGalleryUrls();
  if (!id) {
    el.historyBody.innerHTML = `<div class="history-inner">${galleryTabsHtml('trip')}<div class="empty-state">Nenhum trajeto registrado ainda.</div></div>`;
    return;
  }
  state.historyTripId = id;
  const options = trips.map((t) => `<option value="${escapeHtml(t.id)}"${t.id === id ? ' selected' : ''}>${escapeHtml(`${t.name || 'Trajeto'} · ${fmtDateTime(t.startedAt)}${counts.has(t.id) ? ` · ${counts.get(t.id)} foto(s)` : ''}`)}</option>`).join('');
  el.historyBody.innerHTML = `<div class="history-inner">${galleryTabsHtml('trip')}
    <select class="gallery-trip-select" data-gallery-select aria-label="Escolher trajeto">${options}</select>
    <div class="detail-map-wrap">
      <div id="detailMap" class="detail-map"></div>
      <button class="mini-btn detail-map-reset hidden" type="button" data-action="map-reset">Trajeto todo</button>
    </div>
    <div id="galleryItems" class="gallery-items"><div class="empty-state">Carregando trajeto…</div></div>
  </div>`;
  const list = $id('galleryItems');
  let data;
  try {
    data = await loadDetailData(id);
  } catch {
    if (list.isConnected) list.innerHTML = '<div class="empty-state">Não consegui abrir este trajeto. Se ele está só no servidor, precisa de internet.</div>';
    return;
  }
  if (!list.isConnected) return;
  state.detailData = data;
  const items = tripGalleryItems(allPhotos.filter((p) => p.tripId === id), data.events || []);
  list.innerHTML = items.length
    ? items.map((item, i) => `<article class="gallery-item" data-gallery-item="${i}">
        <div class="gallery-item-head"><span class="gallery-num ${item.kind}">${i + 1}</span>
          <div><b>${item.kind === 'photo' ? 'Foto' : `Ponto${item.note ? `: ${escapeHtml(item.note)}` : ' marcado'}`}</b>
          <small>${escapeHtml(fmtDateTime(item.t))}${item.place ? ` · ${escapeHtml(item.place)}` : ''}</small></div>
          ${item.coord ? `<button class="mini-btn" type="button" data-gallery-focus="${i}">Ver no mapa</button>` : '<small>Sem localização</small>'}
        </div>
        ${item.photos.length ? `<div class="gallery-shots">${item.photos.map((p) => `<button type="button" data-photo-open="${escapeHtml(p.id)}" aria-label="Abrir foto ${PHOTO_LABEL[p.facing].toLowerCase()}"><img src="${thumbUrl(p)}" alt=""><span>${PHOTO_LABEL[p.facing]}</span></button>`).join('')}</div>` : ''}
      </article>`).join('')
    : '<div class="empty-state">Este trajeto não tem fotos nem pontos marcados.<br>Durante o trajeto, diga FOTO ou marque um PONTO.</div>';
  initDetailMap(data, items);
}

function highlightGalleryItem(index) {
  el.historyBody.querySelectorAll('.gallery-item').forEach((node) => {
    const hit = node.dataset.galleryItem === String(index);
    node.classList.toggle('is-active', hit);
    if (hit) node.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
}

function addGalleryMarkers(map, items, bounds) {
  map._galleryMarkers = items.map((item, i) => {
    if (!item.coord) return null;
    const thumb = item.photos[0];
    const icon = L.divIcon({
      className: 'gallery-map-marker',
      html: `${thumb ? `<img src="${thumbUrl(thumb)}" alt="">` : ''}<span class="gallery-num ${item.kind}">${i + 1}</span>`,
      iconSize: thumb ? [52, 52] : [28, 28],
    });
    const title = item.kind === 'photo' ? `Foto ${i + 1}` : `Ponto ${i + 1}`;
    bounds.extend(item.coord);
    return L.marker(item.coord, { icon, title, riseOnHover: true })
      .addTo(map)
      .bindTooltip(escapeHtml(item.note || title), { direction: 'top', offset: [0, thumb ? -26 : -14] })
      .on('click', () => {
        highlightGalleryItem(i);
        if (thumb) openPhotoViewer(thumb);
      });
  });
}

function focusGalleryItem(index) {
  const marker = state.detailMap?._galleryMarkers?.[index];
  if (!marker) {
    showToast('Mapa indisponível neste aparelho');
    return;
  }
  highlightGalleryItem(index);
  state.detailMap.setView(marker.getLatLng(), Math.max(state.detailMap.getZoom(), 17), { animate: false });
  marker.openTooltip();
  $id('detailMap').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function photoMeta(photo) {
  const lines = [
    photo.tripId ? `Trajeto: ${photo.tripName || 'sem nome'}` : 'Sem trajeto',
    `${fmtDateTime(photo.t)}${photo.kmh > 0 ? ` · ${photo.kmh} km/h` : ''}`,
  ];
  if (photo.place) lines.push(`Local: ${photo.place}`);
  return lines.map((line) => `<span>${escapeHtml(line)}</span>`).join('');
}

// Foto grande com o trajeto e o local onde foi tirada.
async function openPhotoViewer(photo) {
  const url = URL.createObjectURL(photo.blob);
  const id = escapeHtml(photo.id);
  const viewer = document.createElement('dialog');
  let map = null;
  viewer.className = 'photo-viewer';
  viewer.setAttribute('aria-label', `Foto ${PHOTO_LABEL[photo.facing].toLowerCase()}`);
  viewer.innerHTML = `<button class="icon-btn photo-viewer-close" type="button" data-viewer-close aria-label="Fechar">✕</button>
    <img src="${url}" alt="Foto ${PHOTO_LABEL[photo.facing].toLowerCase()}">
    <div class="photo-viewer-info">
      <b>Foto ${PHOTO_LABEL[photo.facing].toLowerCase()}</b>
      <div data-viewer-meta>${photoMeta(photo)}</div>
      ${photo.lat == null ? '<span>Sem localização: o GPS não tinha sinal nessa hora.</span>' : `<a href="https://www.google.com/maps?q=${photo.lat},${photo.lon}" target="_blank" rel="noopener">${photo.lat.toFixed(5)}, ${photo.lon.toFixed(5)}</a>
      <div class="photo-viewer-map"></div>`}
      <div class="photo-item-actions">
        <button class="mini-btn" type="button" data-photo-save="${id}">Baixar</button>
        ${photo.tripId ? `<button class="mini-btn" type="button" data-viewer-trip="${escapeHtml(photo.tripId)}">Ver galeria do trajeto</button>` : ''}
      </div>
    </div>`;
  viewer.addEventListener('click', (e) => {
    const tripBtn = e.target.closest('[data-viewer-trip]');
    if (tripBtn) renderTripGallery(tripBtn.dataset.viewerTrip).catch(() => {});
    if (tripBtn || e.target === viewer || e.target.closest('[data-viewer-close]')) viewer.close();
    else handlePhotoClick(e.target).catch(() => {});
  });
  viewer.addEventListener('close', () => {
    map?.remove();
    map = null;
    viewer.remove();
    URL.revokeObjectURL(url);
  });
  document.body.append(viewer);
  viewer.showModal();
  if (photo.lat == null) return;

  const spot = [photo.lat, photo.lon];
  if (window.L) {
    map = createMap(viewer.querySelector('.photo-viewer-map'));
    map.setView(spot, 16);
    L.circleMarker(spot, { radius: 9, color: '#fff', fillColor: '#ffb020', fillOpacity: 1, weight: 3 }).addTo(map).bindTooltip('Local da foto');
    if (photo.tripId) {
      const data = await loadDetailData(photo.tripId).catch(() => null);
      if (data && map) {
        const bounds = L.latLngBounds([spot]);
        drawTrack(map, data, bounds);
        // Sem animação: fechar a foto no meio do zoom quebraria o mapa.
        map.fitBounds(bounds.pad(0.15), { maxZoom: 16, animate: false });
      }
    }
  }
  if (!photo.place && navigator.onLine) {
    const place = await reverseGeocode(photo.lat, photo.lon).catch(() => null);
    if (!place?.name) return;
    photo.place = [place.name, place.state].filter(Boolean).join(', ');
    // A foto pode ter sido excluída enquanto o endereço era buscado.
    if (await getPhoto(photo.id)) await addPhoto(photo);
    if (viewer.isConnected) viewer.querySelector('[data-viewer-meta]').innerHTML = photoMeta(photo);
  }
}

async function fillDetailPhotos(tripId) {
  const photos = await getTripPhotos(tripId);
  const box = $id('detailPhotos');
  if (!box || state.historyTripId !== tripId) return;
  box.classList.toggle('hidden', !photos.length);
  box.innerHTML = photos.length ? `<div class="detail-section-title">FOTOS</div>${photoCardsHtml(photos)}` : '';
  const map = state.detailMap;
  if (!map) return;
  map._photoLayer?.remove();
  map._photoLayer = L.layerGroup(photos.filter((p) => p.lat != null).map((p) => L.circleMarker([p.lat, p.lon], {
    radius: 7, color: '#fff', fillColor: '#ffb020', fillOpacity: 1, weight: 2,
  }).bindPopup(`📸 ${PHOTO_LABEL[p.facing]} · ${escapeHtml(fmtShortClock(p.t))}`))).addTo(map);
}

async function handlePhotoClick(target) {
  const btn = target.closest('[data-photo-open], [data-photo-save], [data-photo-delete]');
  if (!btn) return false;
  const { photoOpen, photoSave, photoDelete } = btn.dataset;
  const photo = await getPhoto(photoOpen || photoSave || photoDelete);
  if (!photo) return true;
  if (photoDelete) {
    if (!window.confirm('Excluir esta foto do aparelho?')) return true;
    await deletePhoto(photo.id);
    if (state.historyView === 'photos') await renderPhotosView();
    else await fillDetailPhotos(state.historyTripId);
  } else if (photoSave) {
    downloadBlob(`veloff-foto-${timestampSlug(photo.t)}-${PHOTO_LABEL[photo.facing].toLowerCase()}.jpg`, photo.blob);
  } else {
    openPhotoViewer(photo).catch(() => {});
  }
  return true;
}

function highlightStopReportItem(key, { scroll = false } = {}) {
  const wanted = String(key);
  let target = null;
  el.historyBody.querySelectorAll('.stop-report-item').forEach((node) => {
    const hit = node.dataset.stopId === wanted;
    node.classList.toggle('is-active', hit);
    if (hit) target = node;
  });
  if (scroll && target) {
    try { target.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch { /* ignore */ }
  }
}

function highlightStageReportItem(key) {
  const wanted = String(key);
  el.historyBody.querySelectorAll('.stage-report-item').forEach((node) => {
    node.classList.toggle('is-active', node.dataset.stageItem === wanted);
  });
}

function focusStopOnMap(key) {
  const wanted = String(key);
  highlightStopReportItem(wanted);
  const trip = state.detailData?.trip;
  const stops = trip ? sortedStops(trip) : [];
  const idx = stops.findIndex((st, i) => stopReportKey(st, i) === wanted);
  const stop = idx >= 0 ? stops[idx] : null;
  const coord = stopCoord(stop);
  const map = state.detailMap;
  if (!map) {
    showToast('Mapa indisponível neste aparelho');
    return;
  }
  if (!coord) {
    showToast('Esta parada não tem coordenadas no mapa');
    return;
  }
  const marker = state.detailStopMarkers?.get(wanted);
  const latlng = marker ? marker.getLatLng() : L.latLng(coord[0], coord[1]);
  const zoom = Math.max(map.getZoom() || 0, 16);
  if (typeof map.flyTo === 'function') map.flyTo(latlng, zoom, { animate: true, duration: 0.45 });
  else map.setView(latlng, zoom);
  if (marker) marker.openPopup();
}

function focusStageOnMap(stageKey) {
  const wanted = String(stageKey);
  highlightStageReportItem(wanted);
  const map = state.detailMap;
  const data = state.detailData;
  const trip = data?.trip;
  if (!map || !trip || !window.L) {
    showToast('Mapa indisponível neste aparelho');
    return;
  }
  const stages = sortedStages(trip);
  const stage = stages.find((s, i) => String(s.id || i + 1) === wanted);
  if (!stage) return;
  const bounds = L.latLngBounds([]);
  const from = Number.isFinite(stage.startedAt) ? stage.startedAt : 0;
  const to = Number.isFinite(stage.endedAt) ? stage.endedAt : Infinity;
  for (const p of data.points || []) {
    if (Number.isFinite(p.lat) && Number.isFinite(p.lon) && Number.isFinite(p.t) && p.t >= from && p.t <= to) {
      bounds.extend([p.lat, p.lon]);
    }
  }
  for (const st of sortedStops(trip)) {
    if (st.stageBefore === stage.id || st.stageAfter === stage.id) {
      const c = stopCoord(st);
      if (c) bounds.extend(c);
    }
  }
  if (!bounds.isValid()) {
    if (Number.isFinite(stage.startLat) && Number.isFinite(stage.startLon)) bounds.extend([stage.startLat, stage.startLon]);
    if (Number.isFinite(stage.endLat) && Number.isFinite(stage.endLon)) bounds.extend([stage.endLat, stage.endLon]);
  }
  if (!bounds.isValid()) {
    showToast('Este trecho não tem pontos no mapa');
    return;
  }
  if (typeof map.flyToBounds === 'function') map.flyToBounds(bounds, { padding: [32, 32], maxZoom: 16, duration: 0.5 });
  else map.fitBounds(bounds, { padding: [32, 32], maxZoom: 16 });
}

function resetDetailMapView() {
  const map = state.detailMap;
  if (!map || !state.detailMapBounds) {
    showToast('Mapa indisponível neste aparelho');
    return;
  }
  try { map.closePopup(); } catch { /* ignore */ }
  if (typeof map.flyToBounds === 'function') map.flyToBounds(state.detailMapBounds, { padding: [28, 28], maxZoom: 16, duration: 0.45 });
  else map.fitBounds(state.detailMapBounds, { padding: [28, 28], maxZoom: 16 });
  el.historyBody.querySelectorAll('.stop-report-item.is-active, .stage-report-item.is-active').forEach((n) => n.classList.remove('is-active'));
}

function clearDetailMap() {
  try { state.detailMap?.remove(); } catch { /* ignore */ }
  state.detailMap = null;
  state.detailStopMarkers = null;
  state.detailMapBounds = null;
}

function createMap(container) {
  const map = L.map(container, { zoomControl: true, attributionControl: true });
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap',
  }).addTo(map);
  return map;
}

// Rota planejada, caminho percorrido, início e fim.
function drawTrack(map, data, bounds) {
  const routePts = data.trip.route?.points;
  if (Array.isArray(routePts) && routePts.length >= 2) {
    const line = L.polyline(routePts.map((p) => [p[0], p[1]]), {
      color: '#00f5ff', weight: 4, opacity: 0.75, dashArray: '8 8',
    }).addTo(map);
    bounds.extend(line.getBounds());
  }
  const track = data.points.map((p) => [p.lat, p.lon]);
  const simplified = downsampleRoute(track, 3000);
  if (simplified.length >= 2) {
    const line = L.polyline(simplified, { color: '#ff2bd6', weight: 4, opacity: 0.95 }).addTo(map);
    bounds.extend(line.getBounds());
  } else if (simplified.length === 1) {
    bounds.extend(simplified[0]);
  }
  if (track.length) {
    L.circleMarker(track[0], { radius: 6, color: '#c6ff00', fillColor: '#c6ff00', fillOpacity: 1, weight: 2 }).addTo(map).bindPopup('Início');
    L.circleMarker(track[track.length - 1], { radius: 6, color: '#00f5ff', fillColor: '#00f5ff', fillOpacity: 1, weight: 2 }).addTo(map).bindPopup('Fim / última posição');
  }
}

// galleryItems: na galeria do trajeto, mostra fotos e pontos no lugar das paradas.
function initDetailMap(data, galleryItems = null) {
  clearDetailMap();
  const container = document.getElementById('detailMap');
  if (!container) return;
  const resetBtn = container.parentElement?.querySelector('.detail-map-reset');
  if (resetBtn) resetBtn.classList.add('hidden');
  if (!window.L) {
    container.innerHTML = '<div class="map-fallback">Mapa indisponível neste aparelho. O trajeto e as exportações continuam disponíveis.</div>';
    return;
  }
  try {
    const map = createMap(container);
    const bounds = L.latLngBounds([]);
    drawTrack(map, data, bounds);
    for (const ev of data.events || []) {
      if (ev.type === 'city_enter' && Number.isFinite(ev.data?.lat) && Number.isFinite(ev.data?.lon)) {
        L.circleMarker([ev.data.lat, ev.data.lon], {
          radius: 5, color: '#ffd166', fillColor: '#ffd166', fillOpacity: 0.9, weight: 2,
        }).addTo(map).bindPopup(escapeHtml(`${ev.data.city || ''}${ev.data.state ? `, ${ev.data.state}` : ''}`));
      }
    }

    const markers = new Map();
    const stops = galleryItems ? [] : sortedStops(data.trip);
    if (galleryItems) addGalleryMarkers(map, galleryItems, bounds);
    stops.forEach((st, idx) => {
      const coord = stopCoord(st);
      if (!coord) return;
      const n = idx + 1;
      const key = stopReportKey(st, idx);
      const long = st.kind === 'long';
      const dur = stopDurationMs(st);
      const res = stopResolutionLabel(st);
      const icon = L.divIcon({
        className: 'stop-map-marker',
        html: `<span class="stop-map-pin ${long ? 'long' : 'micro'}">${n}</span>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        popupAnchor: [0, -14],
      });
      const marker = L.marker(coord, { icon, title: `Parada ${n}`, keyboard: true }).addTo(map);
      marker.bindTooltip(`Parada ${n}`, { direction: 'top', offset: [0, -13], opacity: 0.9 });
      marker.bindPopup(`<div class="stop-popup">
          <b>Parada ${n} · ${escapeHtml(stopKindLabel(st))}${st.endedAt ? '' : ' · em andamento'}</b>
          <div>${escapeHtml(fmtShortClock(st.startedAt))} · ${escapeHtml(fmtDuration(dur))}</div>
          ${res ? `<div>${escapeHtml(res)}</div>` : ''}
          <div><a href="https://www.google.com/maps?q=${coord[0]},${coord[1]}" target="_blank" rel="noopener">${escapeHtml(coord[0].toFixed(5))}, ${escapeHtml(coord[1].toFixed(5))}</a></div>
        </div>`);
      marker.on('click', () => highlightStopReportItem(key, { scroll: true }));
      markers.set(key, marker);
      bounds.extend(coord);
    });
    state.detailStopMarkers = markers;

    if (bounds.isValid()) {
      state.detailMapBounds = L.latLngBounds(bounds.getSouthWest(), bounds.getNorthEast());
      map.fitBounds(bounds.pad(0.18), { maxZoom: 16 });
      if (resetBtn) resetBtn.classList.remove('hidden');
    } else {
      map.setView([-15.78, -47.93], 4);
    }
    state.detailMap = map;
    setTimeout(() => { try { map.invalidateSize(); } catch { /* ignore */ } }, 80);
  } catch {
    container.innerHTML = '<div class="map-fallback">O mapa não carregou agora. Tente abrir de novo.</div>';
  }
}

function exportDetailCsv() {
  const data = state.detailData;
  if (!data || !data.points.length) {
    showToast('Nenhum ponto para exportar');
    return;
  }
  const csv = exportTripCsv(data.trip, data.points);
  downloadBlob(`veloff-${timestampSlug(data.trip.startedAt)}.csv`, new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  showToast('CSV exportado');
}

function exportDetailTxt() {
  const data = state.detailData;
  if (!data) return;
  const txt = tripTxtFromData(data.trip, data.points, data.events);
  downloadBlob(`veloff-${timestampSlug(data.trip.startedAt)}.txt`, new Blob([txt], { type: 'text/plain;charset=utf-8' }));
  showToast('TXT exportado');
}

async function deleteTripRecord(trip, remoteOnly) {
  if (state.activeTrip?.id === trip.id) {
    showToast('Finalize o trajeto antes de excluí-lo');
    return false;
  }
  const name = trip.name || 'Trajeto';
  if (!window.confirm(`Excluir "${name}"? Essa ação apaga o trajeto do aparelho e do servidor. As fotos continuam na galeria.`)) return false;
  try {
    if (navigator.onLine) {
      try { await deleteTripRemote(trip.id); } catch (err) { if (err.status !== 404) await queueTripDeletion(trip.id); }
    } else {
      await queueTripDeletion(trip.id);
    }
    if (!remoteOnly) await deleteTripLocal(trip.id);
    await detachTripPhotos(trip.id);
    return true;
  } catch (err) {
    showToast(err.message || 'Não consegui excluir o trajeto');
    return false;
  }
}

async function handleDetailAction(action, btn) {
  const data = state.detailData;
  if (!data) return;
  const trip = data.trip;
  if (action === 'export-csv') exportDetailCsv();
  else if (action === 'export-txt') exportDetailTxt();
  else if (action === 'copy-share') {
    const input = document.getElementById('detailShareInput');
    const ok = await copyText(input?.value || '');
    showToast(ok ? 'Link copiado' : 'Não consegui copiar');
  } else if (action === 'create-share') {
    const hours = Number(document.getElementById('detailShareHours')?.value) || 72;
    btn.disabled = true;
    await createShareNow({ ...trip, _remoteOnly: data.remoteOnly }, hours);
    btn.disabled = false;
  } else if (action === 'revoke-share') {
    btn.disabled = true;
    await revokeShareNow({ ...trip, _remoteOnly: data.remoteOnly });
    btn.disabled = false;
  } else if (action === 'map-reset') resetDetailMapView();
  else if (action === 'delete-trip') {
    btn.disabled = true;
    const deleted = await deleteTripRecord(trip, data.remoteOnly);
    if (!deleted) {
      btn.disabled = false;
      return;
    }
    state.detailData = null;
    state.historyTripId = null;
    await refreshHistoryList();
    renderHistoryList();
    updateSyncStatus();
    showToast('Trajeto excluído');
    requestSync(false);
  }
}

function showHistoryPanel() {
  if (!el.dataPanel.classList.contains('hidden')) applyDataPanelOpen(false, false);
  el.historyPanel.classList.remove('hidden');
  document.body.classList.add('history-open');
  state.historyView = 'list';
  renderHistoryList();
  refreshHistoryList().catch(() => {});
  if (navigator.onLine) requestSync(false);
}

function hideHistoryPanel() {
  el.historyPanel.classList.add('hidden');
  document.body.classList.remove('history-open');
  clearDetailMap();
  state.historyView = 'list';
  state.detailData = null;
}

/* ---------- Eventos gerais ---------- */

// Ponto comum do traçado, no lugar e na hora em que o comando foi dado.
function recordPointHere(trip, f) {
  const record = addRecord(trip, {
    type: 'point', t: Date.now(), lat: f.lat, lon: f.lon, alt: f.alt, acc: f.acc,
    kmh: Math.round(state.speed.smoothed * 10) / 10, heading: f.heading, mark: false,
  });
  state.activePoints.push({
    seq: record.seq, t: record.t, lat: record.lat, lon: record.lon, alt: record.alt,
    acc: record.acc, kmh: record.kmh, heading: record.heading, mark: false,
  });
  return record;
}

async function setPointMark(trip, seq, mark) {
  const index = state.activePoints.findIndex((p) => p.seq === seq);
  if (index < 0) return;
  const point = { ...state.activePoints[index], mark };
  state.activePoints[index] = point;
  // Grava o que estiver pendente antes: senão o bloco antigo sobrescreveria a marcação.
  await flushBuffer(trip);
  await addPoints(trip.id, [point]);
}

// O servidor aplica a marcação ao receber o evento (pointSeq).
async function saveMark({ id, trip, pointSeq, lat, lon, note }) {
  const event = recordEvent(trip, 'mark', { lat, lon, markId: id, pointSeq, ...(note ? { note } : {}) });
  setLastAction('Apagar o último ponto marcado?', () => removeMark(trip, event.seq, pointSeq));
  showToast(note ? `Ponto marcado: ${note}` : 'Ponto marcado', note ? 4200 : 2600);
  vibrate(18);
  await setPointMark(trip, pointSeq, true);
  requestSync(false);
  if (activeSheetId === 'tripSheet') refreshTripSheetLive();
}

async function removeMark(trip, markSeq, pointSeq) {
  if (state.activeTrip?.id !== trip.id) {
    showToast('O trajeto já foi encerrado. Diga RETOMAR TRAJETO antes de apagar o ponto.', 4200);
    return;
  }
  recordEvent(state.activeTrip, 'mark_removed', { markSeq, pointSeq });
  state.activeEvents = state.activeEvents.filter((ev) => ev.seq !== markSeq);
  await setPointMark(state.activeTrip, pointSeq, false);
  await deleteEvent(trip.id, markSeq);
  showToast('Ponto apagado');
  voiceSay('Ponto apagado.');
  requestSync(false);
}

async function markPoint() {
  const trip = state.activeTrip;
  if (!trip) {
    showToast('Inicie um trajeto para marcar pontos');
    return;
  }
  if (trip.status !== 'active') {
    showToast('Retome o trajeto antes de marcar um ponto');
    return;
  }
  const f = state.speed.lastFix;
  if (!f) {
    showToast('Aguardando sinal de GPS');
    return;
  }
  if (state.activePoints.length >= MAX_TRACK) {
    showToast('Limite de pontos atingido');
    return;
  }
  await saveMark({ id: uuid(), trip, pointSeq: recordPointHere(trip, f).seq, lat: f.lat, lon: f.lon, note: '' });
}

async function toggleFullscreen() {
  if (state.focusMode) {
    exitFocusMode();
    return;
  }
  enterFocusMode();
  try {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen();
    }
  } catch {
    /* modo focado continua funcionando sem a API de tela cheia */
  }
}

function bindEvents() {
  el.speedTap.addEventListener('click', () => {
    audio.unlock();
    if (state.activeTrip) openTripSheet();
    else startVoiceTrip();
  });
  // A faixa do trajeto (nome, status, destino) abre os mesmos controles que o número da velocidade.
  el.tripStrip.addEventListener('click', () => {
    audio.unlock();
    if (state.activeTrip) openTripSheet();
  });

  el.historyBtn.addEventListener('click', () => {
    closeSheets();
    showHistoryPanel();
  });
  el.settingsBtn.addEventListener('click', () => {
    audio.unlock();
    toggleConfigPanel();
  });
  el.appearanceBtn.addEventListener('click', () => {
    audio.unlock();
    closeConfigPanel();
    if (activeSheetId === 'appearanceSheet') closeSheets();
    else openSheet('appearanceSheet');
  });
  el.configCloseBtn.addEventListener('click', closeConfigPanel);
  document.addEventListener('click', (e) => {
    if (el.configPanel.classList.contains('hidden')) return;
    if (el.configPanel.contains(e.target) || el.settingsBtn.contains(e.target)) return;
    closeConfigPanel();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !el.configPanel.classList.contains('hidden')) closeConfigPanel();
  });
  el.dataCloseBtn?.addEventListener('click', () => applyDataPanelOpen(false));
  el.dataPanel.addEventListener('click', (e) => {
    if (e.target === el.dataPanel) applyDataPanelOpen(false);
  });
  el.dataPanelBtn.addEventListener('click', () => {
    applyDataPanelOpen(el.dataPanel.classList.contains('hidden'));
  });
  el.camBtn.addEventListener('click', () => {
    if (el.camWindow.classList.contains('hidden')) openCamWindow();
    else closeCamWindow();
  });
  el.camToggleBtn.addEventListener('click', () => {
    if (isTransmitting()) {
      showToast('A câmera está na transmissão. Para parar, use PARAR TRANSMISSÃO.', 3600);
      return;
    }
    if (state.camStream) stopCamera();
    else startCamera();
  });
  el.camFlipBtn.addEventListener('click', () => {
    // Transmitindo: troca sem reabrir a câmera (isso derrubaria a transmissão).
    if (isTransmitting()) { if (state.whip.phase === 'live') flipBroadcastCamera(); return; }
    state.camFacing = state.camFacing === 'environment' ? 'user' : 'environment';
    if (state.camStream) startCamera();
  });
  el.camCloseBtn.addEventListener('click', closeCamWindow);
  // Faixa vermelha e logo: tocar na faixa para a transmissão; duplo toque na logo inicia a emergência.
  // A faixa vermelha não para mais a transmissão (antes um toque sem querer encerrava o envio).
  let brandTapAt = 0;
  el.brandMark?.addEventListener('click', () => {
    const now = Date.now();
    if (now - brandTapAt < 450) {
      brandTapAt = 0;
      startEmergencyLive();
    } else {
      brandTapAt = now;
    }
  });
  if (el.emergencyPin) {
    try { el.emergencyPin.value = localStorage.getItem(EMERGENCY_PIN_KEY) || ''; } catch { /* modo privado */ }
    el.emergencyPin.addEventListener('change', () => {
      const value = el.emergencyPin.value.trim();
      try {
        if (value) localStorage.setItem(EMERGENCY_PIN_KEY, value);
        else localStorage.removeItem(EMERGENCY_PIN_KEY);
      } catch { /* modo privado */ }
      showToast(value ? 'PIN da emergência salvo' : 'PIN da emergência removido');
    });
  }
  document.addEventListener('visibilitychange', () => {
    // Ao voltar para o app, a tela volta a não apagar durante a transmissão.
    if (!document.hidden && state.whip.phase === 'live') keepScreenAwakeWhileLive();
  });
  el.camLiveBtn.addEventListener('click', async () => {
    audio.unlock();
    if (isTransmitting()) {
      showToast('Transmitindo. Para parar, use PARAR TRANSMISSÃO ou finalize o trajeto.', 3600);
      return;
    }
    // Endereço vem do servidor (chave cadastrada para a placa). Só abre o campo manual se falhar.
    if (await fetchWhipFresh()) {
      startWhipBroadcast();
    } else {
      el.camServices.classList.remove('hidden');
    }
  });
  try {
    const savedWhipUrl = localStorage.getItem(WHIP_URL_KEY);
    if (savedWhipUrl && el.whipUrlInput) el.whipUrlInput.value = savedWhipUrl;
  } catch { /* modo privado */ }
  if (el.whipUrlInput) {
    el.whipUrlInput.addEventListener('change', () => {
      const value = el.whipUrlInput.value.trim();
      try {
        if (value) localStorage.setItem(WHIP_URL_KEY, value);
        else localStorage.removeItem(WHIP_URL_KEY);
      } catch { /* modo privado */ }
    });
  }
  if (el.whipSourceSelect && !navigator.mediaDevices?.getDisplayMedia) {
    const screenOption = el.whipSourceSelect.querySelector('option[value="screen"]');
    if (screenOption) {
      screenOption.disabled = true;
      screenOption.textContent += ' (indisponível neste aparelho)';
    }
    if (el.whipSourceSelect.value === 'screen') el.whipSourceSelect.value = 'camera';
  }
  el.whipToggleBtn?.addEventListener('click', async () => {
    if (state.whip.phase === 'idle' || state.whip.phase === 'error') {
      // Transmitindo: a janela da câmera fecha sozinha (a câmera e a transmissão continuam).
      // Se falhar, a janela reabre para mostrar o erro.
      el.camWindow.classList.add('hidden');
      el.camBtn.setAttribute('aria-expanded', 'false');
      await startWhipBroadcast();
      if (state.whip.phase === 'error') openCamWindow();
    } else {
      stopWhipBroadcast('usuário');
    }
  });
  updateWhipUI();
  el.copyRecordBtn.addEventListener('click', async () => {
    const p = state.maxPos;
    if (!p) return;
    try {
      await navigator.clipboard.writeText(`${p.lat.toFixed(6)}, ${p.lon.toFixed(6)}`);
      showToast('Coordenadas copiadas');
    } catch {
      showToast('Não consegui copiar as coordenadas');
    }
  });
  el.fullscreenBtn.addEventListener('click', toggleFullscreen);
  document.addEventListener('fullscreenchange', () => {
    if (state.focusMode && !document.fullscreenElement) exitFocusMode();
  });
  document.addEventListener('click', (e) => {
    if (!state.focusMode) return;
    if (e.target.closest?.('[data-keep-focus]')) return;
    e.preventDefault();
    e.stopPropagation();
    exitFocusMode();
  }, true);
  el.gpsStatusBtn?.addEventListener('click', openGeoSheet);
  el.geoRetryBtn?.addEventListener('click', retryGeolocation);
  el.speedTestInput?.addEventListener('input', setTestSpeedFromInput);
  el.speedTestInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      el.speedTestInput.blur();
    }
  });
  el.speedTestClear?.addEventListener('click', clearTestSpeed);
  el.overlay.addEventListener('click', closeSheets);
  document.querySelectorAll('[data-close-sheet]').forEach((btn) => btn.addEventListener('click', closeSheets));

  el.startTripBtn.addEventListener('click', () => startTrip());
  el.startVideoBtn?.addEventListener('click', () => startTrip({ withVideo: true }));
  el.destInput.addEventListener('input', () => {
    runDestSearch();
    updateStartActions();
  });
  // SEM DESTINO: entra em tela cheia e inicia já. Vídeo só se o ajuste "sem destino" estiver marcado.
  el.destVoiceSkipBtn?.addEventListener('click', startSkipDestTrip);
  el.destVoiceBtn?.addEventListener('click', () => {
    if (destVoice.active) {
      stopDestVoice(true);
      return;
    }
    startDestVoice();
  });
  el.destVoiceCloseBtn?.addEventListener('click', () => cancelVoice());
  el.destVoiceModal?.addEventListener('click', (e) => {
    if (e.target === el.destVoiceModal) cancelVoice();
  });
  el.destVoiceConfirmBtn?.addEventListener('click', () => locateDestVoice());
  el.stageNewBtn?.addEventListener('click', () => { handleStageDecision('new_stage').catch(() => {}); });
  el.stagePauseBtn?.addEventListener('click', () => { handleStageDecision('pause').catch(() => {}); });
  el.stageEndBtn?.addEventListener('click', () => { handleStageDecision('finish').catch(() => {}); });
  el.voiceMenuCloseBtn?.addEventListener('click', () => closeVoiceMenu({ restoreFocus: false }));
  el.voiceMenuModal?.addEventListener('click', (e) => {
    if (e.target === el.voiceMenuModal) closeVoiceMenu({ restoreFocus: false });
  });
  el.voiceMenuEndBtn?.addEventListener('click', () => askVoiceEndConfirm());
  el.voiceMenuPauseBtn?.addEventListener('click', () => { voicePauseAction().catch(() => {}); });
  el.voiceMenuVideoBtn?.addEventListener('click', () => { voiceToggleVideo().catch(() => {}); });
  el.voiceMenuPointBtn?.addEventListener('click', () => enterVoicePointMode());
  el.voiceMenuPhotoBtn.addEventListener('click', () => takePhotos());
  el.photoBtn.addEventListener('click', () => takePhotos());
  $id('voiceTrainBtn').addEventListener('click', openVoiceTraining);
  $id('whereBtn').addEventListener('click', () => showWhere());
  $id('whereCloseBtn').addEventListener('click', closeWhere);
  $id('voiceAskYesBtn').addEventListener('click', () => answerVoiceAsk(true));
  $id('voiceAskNoBtn').addEventListener('click', () => answerVoiceAsk(false));
  $id('pointSaveBtn').addEventListener('click', () => { if (pointDraft) savePoint().catch(() => {}); });
  $id('pointCancelBtn').addEventListener('click', () => closePointModal('Ponto cancelado.'));
  $id('pointPhotoBtn').addEventListener('click', () => takePhotos());
  $id('pointRetryBtn').addEventListener('click', () => { if (pointDraft) retryPoint(); });
  $id('summaryReopenBtn').addEventListener('click', () => { reopenLastTrip().catch(() => showToast('Não consegui retomar o trajeto', 3600, 'alert')); });
  $id('voiceTrainEnableBtn').addEventListener('click', enableVoiceFromTraining);
  $id('voiceTrainResetBtn').addEventListener('click', () => {
    voiceTraining.heard.clear();
    try { localStorage.removeItem(VOICE_TRAIN_KEY); } catch { /* modo privado */ }
    $id('voiceTrainHeard').textContent = '';
    renderVoiceTrainingMarks();
  });
  el.destVoiceRetryBtn?.addEventListener('click', () => {
    stopDestVoice(true);
    openListeningModal();
    startDestVoice();
  });
  el.destClearBtn.addEventListener('click', () => {
    resetDestSearch();
    el.destInput.focus();
  });

  el.pauseBtn.addEventListener('click', async () => {
    audio.unlock();
    const trip = state.activeTrip;
    if (!trip) return;
    if (trip.status === 'active') await pauseTrip();
    else await resumeTrip();
  });
  el.markBtn.addEventListener('click', () => { markPoint(); });
  el.finishBtn.addEventListener('click', async () => {
    if (!state.activeTrip) return;
    audio.unlock();
    if (!window.confirm('Parar e finalizar este trajeto? Ele ficará salvo no histórico.')) return;
    await finishTrip();
  });
  el.openDetailFromSheetBtn.addEventListener('click', () => {
    if (!state.activeTrip) return;
    const id = state.activeTrip.id;
    closeSheets();
    el.historyPanel.classList.remove('hidden');
    refreshHistoryList().catch(() => {});
    openHistoryDetail(id);
  });
  el.shareBox.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-share-action]');
    if (!btn || !state.activeTrip) return;
    handleShareAction(btn.dataset.shareAction, el.shareBox, state.activeTrip);
  });

  el.saveSettingsBtn.addEventListener('click', saveSettings);
  bindSettingsEditor();
  document.querySelectorAll('[data-font-picker]').forEach((picker) => {
    picker.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-font-choice]');
      if (!btn) return;
      const id = SPEED_FONT_IDS.includes(btn.dataset.fontChoice) ? btn.dataset.fontChoice : 'digital';
      state.settings.speedFont = id;
      applySpeedFont(id);
      saveSettingsLocal(state.settings);
    });
  });
  el.gaugeGallery?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-gauge-choice]');
    if (!btn) return;
    selectGaugeStyle(btn.dataset.gaugeChoice);
  });
  el.checklistCloseBtn.addEventListener('click', closeChecklistModal);
  el.checklistDoneBtn.addEventListener('click', closeChecklistModal);

  el.summaryOpenDetailBtn.addEventListener('click', () => {
    if (!state.summaryData) return;
    const id = state.summaryData.trip.id;
    closeSheets();
    el.historyPanel.classList.remove('hidden');
    refreshHistoryList().catch(() => {});
    openHistoryDetail(id);
  });
  el.summaryExportCsvBtn.addEventListener('click', () => {
    if (!state.summaryData) return;
    const { trip, points } = state.summaryData;
    if (!points.length) { showToast('Nenhum ponto para exportar'); return; }
    downloadBlob(`veloff-${timestampSlug(trip.startedAt)}.csv`, new Blob([exportTripCsv(trip, points)], { type: 'text/csv;charset=utf-8' }));
    showToast('CSV exportado');
  });
  el.summaryExportTxtBtn.addEventListener('click', () => {
    if (!state.summaryData) return;
    const { trip, points, events } = state.summaryData;
    downloadBlob(`veloff-${timestampSlug(trip.startedAt)}.txt`, new Blob([tripTxtFromData(trip, points, events)], { type: 'text/plain;charset=utf-8' }));
    showToast('TXT exportado');
  });

  el.historyBackBtn.addEventListener('click', () => {
    if (state.historyView !== 'list') {
      renderHistoryList();
      refreshHistoryList().catch(() => {});
    } else {
      hideHistoryPanel();
    }
  });
  el.historyRefreshBtn.addEventListener('click', async () => {
    if (state.historyView === 'detail' && state.historyTripId) {
      await openHistoryDetail(state.historyTripId);
    } else if (state.historyView === 'photos') {
      await renderPhotosView();
    } else if (state.historyView === 'tripGallery') {
      await renderTripGallery(state.historyTripId);
    } else {
      await refreshHistoryList();
    }
    requestSync(true);
  });
  el.historyBody.addEventListener('click', async (e) => {
    const galleryBtn = e.target.closest('[data-gallery]');
    if (galleryBtn) {
      if (galleryBtn.dataset.gallery === 'photos') await renderPhotosView();
      else await renderTripGallery(galleryBtn.dataset.galleryTrip);
      return;
    }
    const focusBtn = e.target.closest('[data-gallery-focus]');
    if (focusBtn) {
      focusGalleryItem(Number(focusBtn.dataset.galleryFocus));
      return;
    }
    if (await handlePhotoClick(e.target)) return;
    const deleteBtn = e.target.closest('[data-delete-trip]');
    if (deleteBtn) {
      e.preventDefault();
      e.stopPropagation();
      const id = deleteBtn.dataset.deleteTrip;
      const trip = state.historyTrips.find((t) => t.id === id);
      if (!trip) return;
      deleteBtn.disabled = true;
      const deleted = await deleteTripRecord(trip, Boolean(trip._remoteOnly));
      if (!deleted) {
        deleteBtn.disabled = false;
        return;
      }
      await refreshHistoryList();
      updateSyncStatus();
      showToast('Trajeto excluído');
      requestSync(false);
      return;
    }
    const stopBtn = e.target.closest('[data-stop-id]');
    if (stopBtn) {
      e.preventDefault();
      focusStopOnMap(stopBtn.dataset.stopId);
      return;
    }
    const stageBtn = e.target.closest('[data-stage-focus]');
    if (stageBtn) {
      e.preventDefault();
      focusStageOnMap(stageBtn.dataset.stageFocus);
      return;
    }
    const actionBtn = e.target.closest('[data-action]');
    if (actionBtn) {
      e.preventDefault();
      handleDetailAction(actionBtn.dataset.action, actionBtn);
      return;
    }
    const card = e.target.closest('[data-trip-id]');
    if (card) openHistoryDetail(card.dataset.tripId);
  });
  el.historyBody.addEventListener('change', (e) => {
    if (e.target.matches('[data-gallery-select]')) renderTripGallery(e.target.value).catch(() => {});
  });
  el.syncPill.addEventListener('click', openSyncSheet);
  el.micPill.addEventListener('click', openVoiceTraining);

  // Menu redondo acima do Aa: abre a folha com todas as opções; cada item aciona o botão original.
  $id('menuFab')?.addEventListener('click', () => { updateMenu(); openSheet('menuSheet'); });
  $id('menuSheet')?.addEventListener('click', (e) => {
    const item = e.target.closest('[data-menu-target]');
    if (!item) return;
    closeSheets({ skipAnim: true });
    // Adiado: o clique original ainda está subindo; sem isso o "fechar ao tocar fora" fecha o painel recém-aberto.
    const target = $id(item.dataset.menuTarget);
    setTimeout(() => target?.click(), 0);
  });
  $id('syncRetryBtn')?.addEventListener('click', () => requestSync(true));

  el.installBtn.addEventListener('click', async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    try { await deferredPrompt.userChoice; } catch { /* ignore */ }
    deferredPrompt = null;
    el.installBtn.classList.add('hidden');
  });
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    el.installBtn.classList.remove('hidden');
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    el.installBtn.classList.add('hidden');
    showToast('Aplicativo instalado');
  });

  const onOnline = () => {
    if (voiceCmd.active || offlineVoiceStatus() === 'error') loadOfflineVoice();
    updateNet();
    requestSync(false);
    const trip = state.activeTrip;
    if (trip) {
      if (trip.wantShare) ensureShareIfNeeded(trip);
      if (trip.destinationLat != null && trip.destinationLon != null && trip.routeStatus !== 'ready') prepareRoute(trip);
    }
    updateSyncStatus();
  };
  const onOffline = () => {
    updateNet();
    updateSyncStatus();
  };
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);
  window.addEventListener('pagehide', () => {
    saveFreeDistance();
    if (state.whip.resourceUrl) {
      fetch(state.whip.resourceUrl, { method: 'DELETE', keepalive: true }).catch(() => {});
    }
    const trip = state.activeTrip;
    if (!trip) return;
    touchTiming(trip);
    markBackground(trip, Date.now(), currentFixForStages());
    syncStageTotals(trip);
    writeTrip(trip).catch(() => {});
    flushBuffer(trip).catch(() => {});
  });
  document.addEventListener('visibilitychange', () => {
    const trip = state.activeTrip;
    if (document.hidden) {
      saveFreeDistance();
      if (voiceCmd.active) {
        stopVoiceRecognition({ keepActive: true });
        if (voiceMenuOpen()) closeVoiceMenu({ restoreFocus: false });
      }
      if (trip) {
        touchTiming(trip);
        markBackground(trip, Date.now(), currentFixForStages());
        syncStageTotals(trip);
        writeTrip(trip).catch(() => {});
        if (trip.status === 'active') flushBuffer(trip).then(() => requestSync(false));
      }
      return;
    }
    ensureVoiceRecognition();
    reviveWatch(5000);
    if (trip?.background) {
      const waitMs = 3000;
      if (state.returnReconcileTimer) clearTimeout(state.returnReconcileTimer);
      state.returnReconcileTimer = setTimeout(() => {
        state.returnReconcileTimer = null;
        if (!document.hidden && state.activeTrip?.background) {
          reconcileTripAfterBackground(currentFixForStages(), Date.now());
        }
      }, waitMs);
    }
    if (state.activeTrip?.status === 'active' || state.focusMode) acquireWakeLock();
    if (navigator.onLine) requestSync(false);
    if (state.historyView === 'list' && !el.historyPanel.classList.contains('hidden')) refreshHistoryList().catch(() => {});
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (state.focusMode) {
        exitFocusMode();
        return;
      }
      if (voiceMenuOpen()) {
        closeVoiceMenu({ restoreFocus: false });
        return;
      }
      if (!el.destVoiceModal.classList.contains('hidden')) {
        closeDestVoiceModal();
        return;
      }
      if (stageDecisionModalOpen()) return;
      if (!el.checklistModal.classList.contains('hidden')) {
        closeChecklistModal();
        return;
      }
      if (activeSheetId) closeSheets();
      else if (!el.dataPanel.classList.contains('hidden')) applyDataPanelOpen(false);
      else if (!el.historyPanel.classList.contains('hidden')) {
        if (state.historyView !== 'list') {
          renderHistoryList();
          refreshHistoryList().catch(() => {});
        } else hideHistoryPanel();
      }
    }
  });
  window.addEventListener('pointerdown', () => { audio.unlock(); }, { once: true, passive: true });
}

/* ---------- Inicialização ---------- */

async function restoreActiveTrip() {
  const id = await getMeta('activeTripId');
  if (!id) return false;
  const trip = await getTrip(id);
  if (!trip || trip.status === 'finished') {
    await setMeta('activeTripId', null).catch(() => {});
    return false;
  }
  const { points, events } = await getTripData(id);
  const chunks = await getChunksByTrip(id);
  ensureStages(trip);
  if (trip.status === 'active') {
    trip.resumeAt = Date.now();
  } else if (trip.status === 'paused') {
    trip.stageState = 'paused';
  }
  syncStageTotals(trip);
  if (!Array.isArray(trip.firedReminders)) trip.firedReminders = {};
  if (!Array.isArray(trip.cityVisits)) trip.cityVisits = [];
  // Próxima troca de cenário a partir do km atual; senão trocaria a cada leitura até alcançar a distância.
  randomNextAtM = (Math.floor((trip.distanceM || 0) / RANDOM_STEP_M) + 1) * RANDOM_STEP_M;
  state.activeTrip = trip;
  state.activePoints = points;
  state.activeEvents = events;
  state.pendingRecords = [];
  state.nextSeq = Math.max(0, ...points.map((p) => p.seq || 0), ...events.map((e) => e.seq || 0)) + 1;
  state.chunkOrder = chunks.length + 1;
  state.currentCity = trip.currentCity || null;
  state.cityCandidate = null;
  state.lastCityCheck = null;
  state.lastLivePush = 0;
  state.lastTripPersist = Date.now();
  state.lastFlush = Date.now();
  renderCityPill();
  return true;
}

async function tick() {
  const trip = state.activeTrip;
  reviveWatch(30000);
  if (trip) {
    processStageTick();
    if (trip.stageState === 'awaitingDecision' && document.hidden) closeStageDecisionModal();
    renderTripHUD();
    if (trip.status === 'active') {
      checkReminders(trip);
      if (state.pendingRecords.length && Date.now() - state.lastFlush >= 5000) {
        flushBuffer(trip).then(() => requestSync(false));
      }
      if (Date.now() - state.lastTripPersist >= 3000) persistActiveTrip(false);
      if (Date.now() - state.lastLivePush >= 5000) pushLive(trip, false);
    }
    if (activeSheetId === 'tripSheet' && !document.hidden) refreshTripSheetLive();
  }
  if (dayKey() !== state.kmTodayDay) {
    state.kmTodayDay = dayKey();
    computeKmTodayBase().catch(() => {});
  }
  renderKmToday();
  if (!el.dataPanel.classList.contains('hidden')) updateDataPanel();
  if (Date.now() - state.lastSyncStatusUpdate >= 4000) updateSyncStatus();
}

async function init() {
  try {
    let storedSettings = loadSettingsLocal();
    if (!storedSettings) {
      try {
        const legacy = await getMeta('settings');
        if (legacy) {
          storedSettings = legacy;
          saveSettingsLocal(legacy);
        }
      } catch { /* ignore */ }
    }
    state.settings = normalizeSettings(storedSettings);
  } catch {
    state.settings = normalizeSettings(null);
  }
  applyVisibility(state.settings.visibility, false);
  applySpeedFont(state.settings.speedFont);
  renderGaugeGallery();
  loadScenarios();
  setupAdBanner();
  setupSpeakNumber();
  refreshFocusPlate();
  applyGaugeStyle(state.settings.gaugeStyle);
  bindVisibilityRail();
  bindEvents();
  el.tourBtn?.addEventListener('click', () => startTour());
  // Sem placa: o app não é usado até informar uma. Depois: boas-vindas (1ª vez) e guia da tela.
  const afterPlate = () => {
    if (!welcomeSeen()) {
      // As boas-vindas explicam os comandos de voz; o toque em Começar é a hora de pedir o microfone.
      setTimeout(() => {
        showWelcome(() => { startIdleVoice({ askPermission: true }); if (!tourSeen()) setTimeout(() => startTour(), 400); });
        // O pacote de voz baixa enquanto a pessoa lê.
        if (state.settings.voiceCommands) loadOfflineVoice();
        renderVoiceLoad();
      }, 300);
    } else if (!tourSeen()) {
      setTimeout(() => startTour(), 800);
    }
  };
  if (!PLATE_RE.test(state.settings.plate || '')) showPlateGate(afterPlate);
  else afterPlate();
  updateNet();
  refreshRecordConfig();
  buildTicks();
  refreshSpeedDisplay();
  updateCompass();
  updatePeakMarker();
  updateRecordUI();
  applyDataPanelOpen(state.settings.dataPanelOpen, false);
  computeKmTodayBase().catch(() => {});

  const restored = await restoreActiveTrip().catch(() => false);
  updateModeUI();
  renderCityPill();

  if (restored) {
    showToast('Trajeto anterior restaurado — o registro continua', 3600);
    if (state.activeTrip?.stageState === 'awaitingDecision') ensureStageDecisionPrompt(state.activeTrip);
    startVoiceCommands();
    if (state.activeTrip?.status === 'active') acquireWakeLock();
  } else {
    startIdleVoice();
  }

  startWatch();
  state.initialized = true;
  setInterval(() => { tick().catch(() => {}); }, 500);

  if (navigator.onLine) {
    requestSync(false);
    loadBuildTag();
    applyBrightnessShown(state.settings.brightnessShown, false);
    el.brightnessToggle?.addEventListener('click', () => applyBrightnessShown(el.visibilityRail.classList.contains('hidden')));
    // ● AO VIVO: abre a câmera para ver ou parar a transmissão.
    el.liveBadge?.addEventListener('click', () => {
      if (el.camWindow.classList.contains('hidden')) openCamWindow();
    });
    // Volta a conexão: revalida placa e canal. Sem internet, o app segue com o que está salvo.
    window.addEventListener('online', () => { syncVehicle(true); loadWhipFromServer(false); refreshRecordConfig(); });
    ensureDevice().then(() => {
      syncVehicle();
      if (!localStorage.getItem(WHIP_URL_KEY)) return loadWhipFromServer(false);
    }).catch(() => {});
  }
  updateSyncStatus();

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
}

init().catch((err) => {
  console.error('[VELOFF] falha ao iniciar', err);
  showToast('O VELOFF não abriu direito. Recarregue a página.', 5000);
});

/* ---------- Banner de publicidade (AdSense) ---------- */

// O banner só aparece quando a tela tem espaço para ele (CSS). Empurra o anúncio só quando o bloco ganha largura,
// porque o AdSense não preenche um bloco escondido.
function setupAdBanner() {
  const ins = document.querySelector('#adBottom ins.adsbygoogle');
  if (!ins || !('ResizeObserver' in window)) return;
  const ro = new ResizeObserver(() => {
    if (ins.dataset.pushed || ins.getBoundingClientRect().width < 250) return;
    ins.dataset.pushed = '1';
    try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch { /* bloqueador de anúncios */ }
    ro.disconnect();
  });
  ro.observe(ins);
}