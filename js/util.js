export const EARTH_R = 6371000;

export function toRad(deg) {
  return (deg * Math.PI) / 180;
}

export function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

export function clampNum(v) {
  return Math.max(0, Number.isFinite(v) ? v : 0);
}

export function normHeading(h) {
  return ((h % 360) + 360) % 360;
}

export function fmt1(n) {
  const v = Number.isFinite(n) ? n : 0;
  return (Math.round(v * 10) / 10).toLocaleString('pt-BR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

export function fmt2(n) {
  const v = Number.isFinite(n) ? n : 0;
  return v.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function fmtInt(n) {
  const v = Number.isFinite(n) ? n : 0;
  return Math.round(v).toLocaleString('pt-BR');
}

export function fmtDuration(ms) {
  const total = Math.max(0, Math.floor((Number.isFinite(ms) ? ms : 0) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function fmtDistance(m) {
  const v = clampNum(m);
  if (v >= 1000) return `${fmt1(v / 1000)} km`;
  return `${Math.round(v)} m`;
}

export function fmtEta(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  const mins = Math.round(seconds / 60);
  if (mins < 1) return 'menos de 1 min';
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function fmtClock(ms) {
  if (!ms) return '—';
  return new Date(ms).toLocaleTimeString('pt-BR', {
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  });
}

export function fmtShortClock(ms) {
  if (!ms) return '—';
  return new Date(ms).toLocaleTimeString('pt-BR', {
    hour: '2-digit', minute: '2-digit', hour12: false,
  });
}

export function fmtDateTime(ms) {
  if (!ms) return '—';
  return new Date(ms).toLocaleString('pt-BR', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
  });
}

export function fmtDateTimeShort(ms) {
  if (!ms) return '—';
  return new Date(ms).toLocaleString('pt-BR', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  });
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

export function uuid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function debounce(fn, wait = 250) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

export function haversine(a, b) {
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function bearing(a, b) {
  const p1 = toRad(a.lat);
  const p2 = toRad(b.lat);
  const dl = toRad(b.lon - a.lon);
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return (Math.atan2(y, x) * 180) / Math.PI;
}

const routeCache = new WeakMap();

function routeMetrics(points) {
  let cached = routeCache.get(points);
  if (cached) return cached;
  const cum = [0];
  for (let i = 1; i < points.length; i++) {
    const a = { lat: points[i - 1][0], lon: points[i - 1][1] };
    const b = { lat: points[i][0], lon: points[i][1] };
    cum.push(cum[i - 1] + haversine(a, b));
  }
  cached = { cum, total: cum[cum.length - 1] || 0 };
  routeCache.set(points, cached);
  return cached;
}

export function routeLength(points) {
  if (!Array.isArray(points) || points.length < 2) return 0;
  return routeMetrics(points).total;
}

export function progressOnRoute(points, pos) {
  if (!Array.isArray(points) || points.length < 2 || !pos) return null;
  const { cum, total } = routeMetrics(points);
  if (total <= 0) return null;
  const latScale = Math.cos(toRad(pos.lat));
  const mx = (lon) => toRad(lon - pos.lon) * EARTH_R * latScale;
  const my = (lat) => toRad(lat - pos.lat) * EARTH_R;
  let bestD2 = Infinity;
  let bestCum = 0;
  for (let i = 1; i < points.length; i++) {
    const ax = mx(points[i - 1][1]);
    const ay = my(points[i - 1][0]);
    const bx = mx(points[i][1]);
    const by = my(points[i][0]);
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = len2 > 0 ? -(ax * dx + ay * dy) / len2 : 0;
    t = clamp(t, 0, 1);
    const px = ax + dx * t;
    const py = ay + dy * t;
    const d2 = px * px + py * py;
    if (d2 < bestD2) {
      bestD2 = d2;
      const segLen = cum[i] - cum[i - 1];
      bestCum = cum[i - 1] + segLen * t;
    }
  }
  const progressM = clamp(bestCum, 0, total);
  return {
    progressM,
    remainingM: Math.max(0, total - progressM),
    totalM: total,
    fraction: total > 0 ? progressM / total : 0,
    offRouteM: Math.sqrt(bestD2),
  };
}

export function straightProgress(start, dest, current) {
  if (!start || !dest || !current) return null;
  const total = haversine(start, dest);
  if (total <= 0) return null;
  const remaining = haversine(current, dest);
  const progressM = clamp(total - remaining, 0, total);
  return {
    progressM,
    remainingM: remaining,
    totalM: total,
    fraction: progressM / total,
    offRouteM: 0,
    straight: true,
  };
}

export function estimateEta(remainingM, speedKmh, routeDurationS, totalM) {
  if (!Number.isFinite(remainingM) || remainingM <= 0) return 0;
  const speedMs = Number.isFinite(speedKmh) && speedKmh > 8 ? speedKmh / 3.6 : 0;
  if (speedMs > 0) return remainingM / speedMs;
  if (Number.isFinite(routeDurationS) && routeDurationS > 0 && Number.isFinite(totalM) && totalM > 0) {
    return routeDurationS * (remainingM / totalM);
  }
  return null;
}

export function downsampleRoute(points, maxPoints = 1800) {
  if (!Array.isArray(points) || points.length <= maxPoints) return points;
  const stride = Math.ceil(points.length / maxPoints);
  const out = [];
  for (let i = 0; i < points.length; i += stride) out.push(points[i]);
  const last = points[points.length - 1];
  if (out[out.length - 1] !== last) out.push(last);
  return out;
}

export function localLatLon(point) {
  if (Array.isArray(point)) return { lat: point[0], lon: point[1] };
  return { lat: point.lat, lon: point.lon };
}

export function tripTxtHeader(trip) {
  return `# VELOFF TXT v1 trip=${trip.id} name=${JSON.stringify(trip.name || 'Trajeto')} started=${trip.startedAt || 0}`;
}

export function exportTripCsv(trip, points) {
  const start = trip.startedAt || (points[0]?.t ?? 0);
  const lines = ['tempo_s;latitude;longitude;altitude_m;precisao_m;velocidade_kmh;ponto_manual'];
  for (const p of points) {
    const tsec = ((p.t - start) / 1000).toFixed(1).replace('.', ',');
    const alt = Number.isFinite(p.alt) ? String(Math.round(p.alt)) : '';
    const kmh = Number.isFinite(p.kmh) ? String(p.kmh).replace('.', ',') : '';
    lines.push([
      tsec,
      p.lat.toFixed(7),
      p.lon.toFixed(7),
      alt,
      Math.round(p.acc || 0),
      kmh,
      p.mark ? 'sim' : '',
    ].join(';'));
  }
  return `\ufeff${lines.join('\r\n')}`;
}

export function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function timestampSlug(ms = Date.now()) {
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
}
