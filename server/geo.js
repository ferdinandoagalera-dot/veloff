const DEFAULT_UA = 'VELOFF/2.0 (GPS trip journal; https://github.com/ferdinandoagalera-dot/veloff)';

function firstNonEmpty(...values) {
  for (const v of values) {
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return null;
}

function localityFromAddress(address = {}) {
  const name = firstNonEmpty(
    address.city,
    address.town,
    address.village,
    address.municipality,
    address.hamlet,
    address.county,
    address.state_district,
    address.state
  );
  const state = firstNonEmpty(address.state_code, address.state);
  const country = firstNonEmpty(address.country_code, address.country);
  return { name, state, country };
}

export function createGeo(options = {}) {
  const nominatimUrl = (options.nominatimUrl || process.env.NOMINATIM_URL || 'https://nominatim.openstreetmap.org').replace(/\/$/, '');
  const osrmUrl = (options.osrmUrl || process.env.OSRM_URL || 'https://router.project-osrm.org').replace(/\/$/, '');
  const userAgent = options.userAgent || process.env.GEO_USER_AGENT || DEFAULT_UA;
  const timeoutMs = options.timeoutMs || 9000;
  const disabled = options.disabled === true;

  async function fetchJson(url) {
    if (disabled) {
      const err = new Error('Serviço geográfico desativado');
      err.status = 503;
      throw err;
    }
    let res;
    try {
      res = await fetch(url, {
        headers: { 'User-Agent': userAgent, Accept: 'application/json', 'Accept-Language': 'pt-BR,pt;q=0.9' },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (cause) {
      const err = new Error('Serviço geográfico indisponível');
      err.status = 502;
      err.cause = cause;
      throw err;
    }
    if (!res.ok) {
      const err = new Error(`Serviço geográfico respondeu ${res.status}`);
      err.status = 502;
      throw err;
    }
    return res.json();
  }

  return {
    // street: rua e bairro, para ONDE ESTOU; sem isso, só a cidade.
    async reverse(lat, lon, { street = false } = {}) {
      const url = `${nominatimUrl}/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&zoom=${street ? 18 : 10}&addressdetails=1&accept-language=pt-BR`;
      const data = await fetchJson(url);
      const locality = localityFromAddress(data.address);
      if (!locality.name) {
        const err = new Error('Localidade não encontrada');
        err.status = 404;
        throw err;
      }
      const address = data.address || {};
      return {
        ...locality,
        ...(street ? {
          road: firstNonEmpty(address.road, address.pedestrian, address.highway, address.residential),
          suburb: firstNonEmpty(address.suburb, address.neighbourhood, address.quarter, address.city_district),
        } : {}),
        displayName: data.display_name || locality.name, lat: Number(data.lat), lon: Number(data.lon),
      };
    },

    async search(query) {
      const url = `${nominatimUrl}/search?format=jsonv2&q=${encodeURIComponent(query)}&addressdetails=1&limit=6&accept-language=pt-BR`;
      const data = await fetchJson(url);
      if (!Array.isArray(data)) return [];
      return data.slice(0, 6).map((item) => {
        const locality = localityFromAddress(item.address);
        return {
          name: item.name || locality.name || item.display_name,
          displayName: item.display_name,
          lat: Number(item.lat),
          lon: Number(item.lon),
          city: locality.name,
          state: locality.state,
          country: locality.country,
          type: item.type,
        };
      }).filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lon));
    },

    async route(from, to) {
      const coords = `${from.lon},${from.lat};${to.lon},${to.lat}`;
      const url = `${osrmUrl}/route/v1/driving/${coords}?overview=full&geometries=geojson&steps=false&alternatives=false`;
      const data = await fetchJson(url);
      const route = data && Array.isArray(data.routes) ? data.routes[0] : null;
      if (!route || !route.geometry || !Array.isArray(route.geometry.coordinates)) {
        const err = new Error('Rota não encontrada');
        err.status = 404;
        throw err;
      }
      return {
        provider: 'osrm',
        points: route.geometry.coordinates.map(([lon, lat]) => [lat, lon]),
        distanceM: Math.round(route.distance),
        durationS: Math.round(route.duration),
      };
    },
  };
}
