/* Kamand Map: IIT Mandi + Mandi town, in 3D. No build step: MapLibre GL + OpenFreeMap + AWS terrain. */
import * as maplibregl from './vendor/maplibre/maplibre-gl.mjs';

// ---- Config ---------------------------------------------------------------
// Each category covers our own curated places (data/places.geojson) and, where `osm` is set,
// matching points of interest straight from OpenStreetMap via the vector tiles.
const CATEGORIES = {
  pharmacy:   { label: 'Medical stores', color: '#e0245e', icon: '💊', osm: { classes: ['pharmacy'], subclasses: ['pharmacy', 'chemist'] } },
  health:     { label: 'Hospitals',      color: '#d63a4a', icon: '🏥', osm: { classes: ['hospital', 'doctors'], subclasses: ['hospital', 'clinic', 'doctors', 'dentist'] } },
  food:       { label: 'Food & cafés',   color: '#e0702b', icon: '🍽️', osm: { classes: ['restaurant', 'fast_food', 'cafe', 'bar', 'beer', 'ice_cream', 'bakery'], subclasses: ['restaurant', 'fast_food', 'cafe', 'food_court', 'bakery', 'ice_cream'] } },
  market:     { label: 'Markets',        color: '#c48a00', icon: '🛒', osm: { classes: ['grocery'], subclasses: ['marketplace', 'supermarket', 'convenience', 'greengrocer', 'mall', 'department_store', 'general'] } },
  stationery: { label: 'Stationery',     color: '#7a5af5', icon: '✏️', osm: { classes: [], subclasses: ['stationery', 'books', 'copyshop'] } },
  transport:  { label: 'Bus stops',      color: '#0f8aa8', icon: '🚌', osm: { classes: ['bus'], subclasses: ['bus_stop', 'bus_station'] } },
  atm:        { label: 'ATMs & banks',   color: '#1f8f6a', icon: '🏧', osm: { classes: ['bank'], subclasses: ['atm', 'bank'] } },
  cinema:     { label: 'Cinemas',        color: '#222222', icon: '🎬', osm: { classes: ['cinema'], subclasses: ['cinema'] } },
  services:   { label: 'Fuel, police, post', color: '#5b6b78', icon: '⛽', osm: { classes: ['fuel', 'police', 'post'], subclasses: ['fuel', 'police', 'post_office'] } },
  hostel:     { label: 'Hostels',        color: '#8a4fd6', icon: '🛏️' },
  academic:   { label: 'Academic',       color: '#2f6fdb', icon: '🎓' },
  sports:     { label: 'Sports',         color: '#2c9a52', icon: '⚽' },
  admin:      { label: 'Admin',          color: '#5b6b78', icon: '🏛️' },
  shop:       { label: 'Shops',          color: '#c48a00', icon: '🛍️' },
  sight:      { label: 'Sights',         color: '#b0457a', icon: '📸' },
  other:      { label: 'Other',          color: '#607d74', icon: '📍' },
};
// Chips appear in this order; "important" ones first.
const CHIP_ORDER = ['pharmacy', 'food', 'market', 'stationery', 'transport', 'atm', 'health', 'cinema', 'hostel', 'academic', 'sports', 'sight', 'services', 'admin', 'shop', 'other'];

const CATEGORY_NOTES = {
  cinema: 'There is no working cinema in Mandi town right now. A PVR at the upcoming U Mall in Mandi is expected around January 2027. Closest working ones are in Kullu, Manali and Palampur.',
};

const AREAS = [
  { id: 'north', name: 'North Campus', note: 'Academic blocks, hostels, library, auditorium', center: [76.9975, 31.7813], zoom: 16.3, pitch: 45, bearing: -20 },
  { id: 'south', name: 'South Campus', note: 'Near Kamand village, by the Uhl river', center: [76.9850, 31.7740], zoom: 16.3, pitch: 45, bearing: 20 },
  { id: 'kamand', name: 'Kamand valley', note: 'Both campuses and the hills around them', center: [76.9900, 31.7770], zoom: 14.2, pitch: 65, bearing: -30 },
  { id: 'mandi', name: 'Mandi town', note: 'About 14 km from campus', center: [76.9310, 31.7080], zoom: 15.8, pitch: 55, bearing: 0 },
  { id: 'region', name: 'Mandi region', note: 'Campus, town, Kullu and day trips', center: [77.02, 31.80], zoom: 9.6, pitch: 45, bearing: 0 },
];

const START = { center: [76.9910, 31.7775], zoom: 14.8, pitch: 50, bearing: -20 };
const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
const TERRAIN_TILES = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

// ---- State ----------------------------------------------------------------
let places = [];
const markers = new Map();           // id -> { marker, el }
const activeCats = new Set();        // empty = all
let selectedId = null;
let meMarker = null, watchId = null, meLngLat = null;
let is3D = true;

// ---- Helpers --------------------------------------------------------------
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const catOf = (key) => CATEGORIES[key] || CATEGORIES.other;
const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^\w\s]/g, ' ');
const prettify = (s) => String(s || '').replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

function toast(msg, ms = 2800) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), ms);
}

function metersBetween([lng1, lat1], [lng2, lat2]) {
  const R = 6371000, toR = Math.PI / 180;
  const dLat = (lat2 - lat1) * toR, dLng = (lng2 - lng1) * toR;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * toR) * Math.cos(lat2 * toR) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
function distanceText(lngLat) {
  if (!meLngLat) return '';
  const m = metersBetween(meLngLat, lngLat);
  return m < 1000 ? `${Math.round(m)} m away · ~${Math.round(m / 70)} min walk (straight line)` : `${(m / 1000).toFixed(1)} km away (straight line)`;
}
function directionsUrl([lng, lat], walk) {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=${walk ? 'walking' : 'driving'}`;
}

// ---- Map ------------------------------------------------------------------
const map = new maplibregl.Map({
  container: 'map',
  style: STYLE_URL,
  ...START,
  maxPitch: 80,
  attributionControl: { compact: true },
  hash: false,
});
map.addControl(new maplibregl.NavigationControl({ visualizePitch: true, showCompass: true }), 'bottom-right');
map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');

function findOsmSource() {
  const sources = map.getStyle().sources;
  return Object.keys(sources).find((k) => sources[k].type === 'vector') || 'openmaptiles';
}
function firstSymbolLayer() {
  return map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
}

function addTerrain() {
  if (!map.getSource('terrain-dem')) {
    map.addSource('terrain-dem', { type: 'raster-dem', tiles: [TERRAIN_TILES], encoding: 'terrarium', tileSize: 256, maxzoom: 14, attribution: 'Terrain: Mapzen / AWS Open Data' });
  }
  if (!map.getSource('hillshade-dem')) {
    map.addSource('hillshade-dem', { type: 'raster-dem', tiles: [TERRAIN_TILES], encoding: 'terrarium', tileSize: 256, maxzoom: 14 });
  }
  if (!map.getLayer('hillshade')) {
    map.addLayer({ id: 'hillshade', type: 'hillshade', source: 'hillshade-dem', paint: { 'hillshade-exaggeration': ['interpolate', ['linear'], ['zoom'], 10, 0.3, 15, 0.15, 17, 0], 'hillshade-shadow-color': '#5a6b66', 'hillshade-highlight-color': 'rgba(255,255,255,0)', 'hillshade-accent-color': 'rgba(0,0,0,0)' } }, firstSymbolLayer());
  }
  map.setTerrain({ source: 'terrain-dem', exaggeration: 1 });
  try { map.setSky({ 'sky-color': '#9cc9f0', 'horizon-color': '#e6f1f7', 'fog-color': '#e6f1f7', 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.4 }); } catch { /* older styles */ }
}

function ensure3DBuildings(osmSource) {
  // Liberty style already ships a 3D building layer; add our own only if it's missing.
  const has = map.getStyle().layers.some((l) => l.type === 'fill-extrusion');
  if (has) return;
  map.addLayer({
    id: 'kamand-buildings-3d', type: 'fill-extrusion', source: osmSource, 'source-layer': 'building', minzoom: 14,
    paint: {
      'fill-extrusion-color': '#d9d2c5',
      'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 6],
      'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
      'fill-extrusion-opacity': 0.85,
    },
  });
}

// Highlight layers for OpenStreetMap points of interest (pharmacies, food, markets…)
const OSM_LAYER_IDS = [];
function osmFilter(osm) {
  return ['any',
    ['in', ['get', 'class'], ['literal', osm.classes]],
    ['in', ['get', 'subclass'], ['literal', osm.subclasses]],
  ];
}
function addOsmHighlights(osmSource) {
  for (const [key, c] of Object.entries(CATEGORIES)) {
    if (!c.osm) continue;
    const id = `hl-${key}`;
    map.addLayer({
      id, type: 'circle', source: osmSource, 'source-layer': 'poi', minzoom: 13, filter: osmFilter(c.osm),
      metadata: { category: key },
      paint: {
        'circle-color': c.color,
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 13, 4, 17, 9],
        'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2,
        'circle-pitch-alignment': 'viewport',
      },
    });
    map.addLayer({
      id: `${id}-label`, type: 'symbol', source: osmSource, 'source-layer': 'poi', minzoom: 15.5, filter: osmFilter(c.osm),
      layout: {
        'text-field': ['coalesce', ['get', 'name_en'], ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']],
        'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-offset': [0, 1.1], 'text-anchor': 'top', 'text-optional': true,
      },
      paint: { 'text-color': c.color, 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 },
    });
    OSM_LAYER_IDS.push(id);
    map.on('click', id, (e) => { e.preventDefault?.(); showOsmPoi(e.features[0], key); });
    map.on('mouseenter', id, () => (map.getCanvas().style.cursor = 'pointer'));
    map.on('mouseleave', id, () => (map.getCanvas().style.cursor = ''));
  }
}

function applyOsmVisibility() {
  for (const id of OSM_LAYER_IDS) {
    const key = id.slice(3);
    const vis = activeCats.size === 0 || activeCats.has(key) ? 'visible' : 'none';
    map.setLayoutProperty(id, 'visibility', vis);
    map.setLayoutProperty(`${id}-label`, 'visibility', vis);
  }
}

function showOsmPoi(f, key) {
  const c = catOf(key);
  const p = f.properties;
  const name = p.name_en || p['name:en'] || p['name:latin'] || p.name || prettify(p.subclass || p.class);
  const ll = f.geometry.coordinates;
  const dist = distanceText(ll);
  clearSelection();
  history.replaceState(null, '', location.pathname + location.search);
  openSheet(`
    <h2>${esc(name)}</h2>
    <div class="meta">
      <span><span class="dot" style="background:${c.color}"></span> ${esc(prettify(p.subclass || p.class))}</span>
      ${dist ? `<span>${esc(dist)}</span>` : ''}
      <span class="tag-osm">From OpenStreetMap</span>
    </div>
    <div class="actions">
      <a class="btn btn-primary" href="${directionsUrl(ll, metersBetween(meLngLat || ll, ll) < 2500)}" target="_blank" rel="noopener">Directions</a>
      <a class="btn" href="https://www.openstreetmap.org/note/new#map=19/${ll[1]}/${ll[0]}" target="_blank" rel="noopener">Wrong or closed?</a>
    </div>`);
}

// ---- Curated places -------------------------------------------------------
async function loadPlaces() {
  const res = await fetch('data/places.geojson', { cache: 'no-cache' });
  const gj = await res.json();
  places = gj.features.map((f) => ({
    ...f.properties,
    lngLat: f.geometry.coordinates,
    _search: norm([f.properties.name, ...(f.properties.aliases || []), f.properties.description, f.properties.area, catOf(f.properties.category).label].join(' ')),
  }));
}

function visiblePlaces() { return places.filter((p) => activeCats.size === 0 || activeCats.has(p.category)); }

function makePin(p) {
  const c = catOf(p.category);
  const el = document.createElement('button');
  el.className = 'pin-wrap';
  el.setAttribute('aria-label', p.name);
  el.title = p.name;
  el.innerHTML = `<div class="pin" style="background:${c.color}"><span>${c.icon}</span></div>`;
  el.addEventListener('click', (e) => { e.stopPropagation(); selectPlace(p.id); });
  return el;
}

function renderMarkers() {
  const show = new Set(visiblePlaces().map((p) => p.id));
  for (const p of places) {
    let m = markers.get(p.id);
    if (show.has(p.id)) {
      if (!m) {
        const el = makePin(p);
        m = { el, marker: new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat(p.lngLat) };
        markers.set(p.id, m);
      }
      m.marker.addTo(map);
      m.el.querySelector('.pin').classList.toggle('selected', p.id === selectedId);
    } else if (m) m.marker.remove();
  }
}

// ---- Category chips -------------------------------------------------------
function renderChips() {
  const wrap = $('#chips');
  wrap.innerHTML = '';
  const mk = (label, pressed, onClick, color) => {
    const b = document.createElement('button');
    b.className = 'chip';
    b.innerHTML = (color ? `<span class="dot" style="background:${color}"></span>` : '') + esc(label);
    b.setAttribute('aria-pressed', String(pressed));
    b.onclick = onClick;
    wrap.appendChild(b);
  };
  mk('All', activeCats.size === 0, () => { activeCats.clear(); refreshFilters(); });
  const used = new Set(places.map((p) => p.category));
  for (const key of CHIP_ORDER) {
    const c = CATEGORIES[key];
    if (!c.osm && !used.has(key)) continue;
    mk(`${c.icon} ${c.label}`, activeCats.has(key), () => {
      activeCats.has(key) ? activeCats.delete(key) : activeCats.add(key);
      refreshFilters();
      if (activeCats.has(key)) {
        if (CATEGORY_NOTES[key]) toast(CATEGORY_NOTES[key], 8000);
        else if (c.osm && map.getZoom() < 14) toast(`Zoom in to see ${c.label.toLowerCase()}`);
      }
    });
  }
}
function refreshFilters() { renderChips(); renderMarkers(); applyOsmVisibility(); }

// ---- Search ---------------------------------------------------------------
const searchEl = $('#search'), resultsEl = $('#results'), clearEl = $('#clear-search');

function osmSearch(terms) {
  // Search named OSM POIs currently loaded in the view (cheap, works offline for viewed areas).
  const seen = new Set(), out = [];
  for (const f of map.querySourceFeatures(findOsmSource(), { sourceLayer: 'poi' })) {
    const p = f.properties;
    const name = p.name_en || p['name:en'] || p['name:latin'] || p.name;
    if (!name) continue;
    const hay = norm(`${name} ${p.class} ${p.subclass}`);
    if (!terms.every((t) => hay.includes(t))) continue;
    const k = name + f.geometry.coordinates.join();
    if (seen.has(k)) continue; seen.add(k);
    const cat = Object.entries(CATEGORIES).find(([, c]) => c.osm && (c.osm.classes.includes(p.class) || c.osm.subclasses.includes(p.subclass)))?.[0] || 'other';
    out.push({ osm: true, name, cat, lngLat: f.geometry.coordinates, f });
    if (out.length >= 6) break;
  }
  return out;
}

function search(q) {
  const terms = norm(q).split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  const own = places
    .map((p) => {
      let score = 0;
      for (const t of terms) {
        if (!p._search.includes(t)) return null;
        const n = norm(p.name);
        score += n.startsWith(t) ? 3 : n.includes(t) ? 2 : 1;
      }
      return { p, score };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score || a.p.name.localeCompare(b.p.name))
    .slice(0, 10)
    .map(({ p }) => ({ osm: false, name: p.name, cat: p.category, sub: p.area, id: p.id }));
  return own.concat(map.isStyleLoaded() ? osmSearch(terms) : []);
}

let lastHits = [];
function renderResults() {
  const q = searchEl.value.trim();
  clearEl.hidden = !q;
  if (!q) { resultsEl.hidden = true; return; }
  lastHits = search(q);
  resultsEl.hidden = false;
  resultsEl.innerHTML = lastHits.length
    ? lastHits.map((h, i) => `<button class="result" role="option" data-i="${i}">
        <span class="dot" style="background:${catOf(h.cat).color}"></span>
        <span><strong>${esc(h.name)}</strong><small>${esc(catOf(h.cat).label)}${h.sub ? ' · ' + esc(h.sub) : ''}${h.osm ? ' · OpenStreetMap' : ''}</small></span>
      </button>`).join('')
    : `<div class="result-empty">No places match “${esc(q)}”.</div>`;
}
searchEl.addEventListener('input', renderResults);
searchEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') resultsEl.querySelector('.result')?.click();
  if (e.key === 'Escape') { searchEl.value = ''; renderResults(); }
});
resultsEl.addEventListener('click', (e) => {
  const b = e.target.closest('.result'); if (!b) return;
  const h = lastHits[Number(b.dataset.i)];
  if (h.osm) { map.flyTo({ center: h.lngLat, zoom: 17.5, pitch: 60 }); showOsmPoi(h.f, h.cat); }
  else selectPlace(h.id, { fly: true });
  resultsEl.hidden = true; searchEl.blur();
});
clearEl.onclick = () => { searchEl.value = ''; renderResults(); searchEl.focus(); };

// ---- Bottom sheet ---------------------------------------------------------
const sheet = $('#sheet'), sheetBody = $('#sheet-body');
function openSheet(html) { sheetBody.innerHTML = html; sheet.hidden = false; sheet.scrollTop = 0; document.body.classList.add('sheet-open'); }
function clearSelection() {
  if (!selectedId) return;
  const m = markers.get(selectedId); selectedId = null;
  m?.el.querySelector('.pin').classList.remove('selected');
}
function closeSheet() {
  sheet.hidden = true; document.body.classList.remove('sheet-open'); clearSelection();
  if (location.hash.startsWith('#place=')) history.replaceState(null, '', location.pathname + location.search);
}
$('#sheet-close').onclick = closeSheet;
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheet.hidden) closeSheet(); });

function selectPlace(id, { fly = false } = {}) {
  const p = places.find((x) => x.id === id);
  if (!p) return;
  if (activeCats.size && !activeCats.has(p.category)) { activeCats.clear(); refreshFilters(); }
  clearSelection(); selectedId = id;
  markers.get(id)?.el.querySelector('.pin').classList.add('selected');
  if (fly) map.flyTo({ center: p.lngLat, zoom: Math.max(map.getZoom(), p.area === 'Nearby towns' || p.area === 'Around Mandi' ? 14 : 17), pitch: 45, duration: 1400 });
  history.replaceState(null, '', '#place=' + encodeURIComponent(id));

  const c = catOf(p.category);
  const walk = ['North Campus', 'South Campus', 'Kamand'].includes(p.area);
  const dist = distanceText(p.lngLat);
  openSheet(`
    <h2>${esc(p.name)}</h2>
    <div class="meta">
      <span><span class="dot" style="background:${c.color}"></span> ${esc(c.label)}</span>
      ${p.area ? `<span>${esc(p.area)}</span>` : ''}
      ${dist ? `<span>${esc(dist)}</span>` : ''}
      ${p.verified ? '' : '<span class="tag-warn" title="Pin position not yet checked on the ground">Approx. location</span>'}
    </div>
    ${p.description ? `<p class="desc">${esc(p.description)}</p>` : ''}
    ${p.timings ? `<p class="meta">🕒 ${esc(p.timings)}</p>` : ''}
    ${p.phone ? `<p class="meta">📞 <a href="tel:${esc(p.phone)}">${esc(p.phone)}</a></p>` : ''}
    <div class="actions">
      <a class="btn btn-primary" href="${directionsUrl(p.lngLat, walk)}" target="_blank" rel="noopener">Directions</a>
      <button class="btn" id="share-btn">Share</button>
    </div>`);
  $('#share-btn').onclick = () => sharePlace(p);
}

async function sharePlace(p) {
  const url = location.origin + location.pathname + '#place=' + encodeURIComponent(p.id);
  try {
    if (navigator.share) { await navigator.share({ title: p.name, text: `Meet me at ${p.name}`, url }); return; }
    await navigator.clipboard.writeText(url); toast('Link copied');
  } catch (e) { if (e.name !== 'AbortError') toast(url, 6000); }
}

// ---- Areas, 2D/3D ---------------------------------------------------------
$('#btn-areas').onclick = () => {
  openSheet(`<h2>Jump to</h2>${AREAS.map((a) =>
    `<button class="list-btn" data-area="${a.id}"><span><strong>${esc(a.name)}</strong><br><small>${esc(a.note)}</small></span><span>›</span></button>`).join('')}`);
  sheetBody.querySelectorAll('[data-area]').forEach((b) => (b.onclick = () => {
    const a = AREAS.find((x) => x.id === b.dataset.area);
    map.flyTo({ center: a.center, zoom: a.zoom, pitch: is3D ? a.pitch : 0, bearing: is3D ? a.bearing : 0, duration: 2000 });
    closeSheet();
  }));
};

const btn3d = $('#btn-3d');
btn3d.onclick = () => {
  is3D = !is3D;
  btn3d.textContent = is3D ? '2D' : '3D';
  btn3d.setAttribute('aria-label', is3D ? 'Switch to flat 2D view' : 'Switch to 3D view');
  if (is3D) { map.setTerrain({ source: 'terrain-dem', exaggeration: 1 }); map.easeTo({ pitch: 60, bearing: -20, duration: 900 }); }
  else { map.setTerrain(null); map.easeTo({ pitch: 0, bearing: 0, duration: 900 }); }
};

// ---- Bus timings ----------------------------------------------------------
const toMin = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
$('#btn-bus').onclick = async () => {
  let bus;
  try { bus = await (await fetch('data/bus.json', { cache: 'no-cache' })).json(); }
  catch { openSheet('<h2>Bus timings</h2><p class="desc">Couldn’t load timings. Are you offline?</p>'); return; }
  const now = new Date(), nowMin = now.getHours() * 60 + now.getMinutes();
  const routes = bus.routes.map((r) => {
    const nextIdx = r.departures.findIndex((d) => toMin(d) >= nowMin);
    return `<h3>${esc(r.from)} → ${esc(r.to)}</h3>
      ${r.note ? `<p class="meta">${esc(r.note)}</p>` : ''}
      <div class="timings">${r.departures.map((d, i) => `<span class="${i === nextIdx ? 'next' : i < nextIdx || nextIdx < 0 ? 'past' : ''}">${esc(d)}</span>`).join('')}</div>
      <p class="meta">${nextIdx >= 0 ? `Next: <strong>${esc(r.departures[nextIdx])}</strong>` : 'No more buses today'}</p>`;
  }).join('');
  openSheet(`<h2>Bus timings</h2>
    ${bus.verified ? `<p class="meta">Updated ${esc(bus.updated)}</p>` : '<p><span class="tag-warn">Sample timings: not official yet</span></p>'}
    ${routes}
    ${bus.source ? `<p class="meta">Source: ${esc(bus.source)}</p>` : ''}`);
};

// ---- Geolocation ----------------------------------------------------------
const locateBtn = $('#btn-locate');
let followOnce = false;
locateBtn.onclick = () => {
  if (!('geolocation' in navigator)) { toast('Location is not available on this device'); return; }
  if (meLngLat) { map.flyTo({ center: meLngLat, zoom: Math.max(map.getZoom(), 17) }); return; }
  followOnce = true; locateBtn.classList.add('active'); toast('Finding you…');
  watchId = navigator.geolocation.watchPosition(onPos, onPosErr, { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 });
};
function onPos(pos) {
  meLngLat = [pos.coords.longitude, pos.coords.latitude];
  if (!meMarker) {
    const el = document.createElement('div'); el.className = 'me-dot';
    meMarker = new maplibregl.Marker({ element: el }).setLngLat(meLngLat).addTo(map);
  } else meMarker.setLngLat(meLngLat);
  if (followOnce) { followOnce = false; map.flyTo({ center: meLngLat, zoom: 17, pitch: is3D ? 55 : 0 }); }
}
function onPosErr(err) {
  locateBtn.classList.remove('active');
  if (watchId !== null) { navigator.geolocation.clearWatch(watchId); watchId = null; }
  toast(err.code === 1 ? 'Location permission denied' : 'Couldn’t get your location');
}

// ---- Long-press / right-click: drop a pin (to add or fix places) ------------
function droppedPin({ lng, lat }) {
  const la = lat.toFixed(6), ln = lng.toFixed(6);
  const snippet = JSON.stringify({ type: 'Feature', properties: { id: 'new-place', name: 'New place', category: 'other', area: '', description: '', verified: true }, geometry: { type: 'Point', coordinates: [Number(ln), Number(la)] } }, null, 2);
  clearSelection();
  openSheet(`<h2>Dropped pin</h2>
    <p class="meta">Coordinates: <code class="coords">${la}, ${ln}</code></p>
    <div class="actions">
      <a class="btn btn-primary" target="_blank" rel="noopener" href="${directionsUrl([ln, la], false)}">Directions</a>
      <button class="btn" id="copy-feature">Copy as GeoJSON</button>
    </div>
    <p class="meta" style="margin-top:12px">Adding or fixing a place? Copy this into <code>data/places.geojson</code>.</p>`);
  $('#copy-feature').onclick = async () => {
    try { await navigator.clipboard.writeText(snippet); toast('Copied. Paste it into places.geojson'); }
    catch { toast('Copy failed. Long-press the coordinates to copy them'); }
  };
}
map.on('contextmenu', (e) => droppedPin(e.lngLat));
let pressTimer = null;
map.on('touchstart', (e) => {
  if (e.originalEvent.touches.length !== 1) return;
  pressTimer = setTimeout(() => droppedPin(e.lngLat), 650);
});
['touchend', 'touchcancel', 'movestart', 'pitchstart', 'zoomstart'].forEach((ev) => map.on(ev, () => clearTimeout(pressTimer)));
map.on('click', () => { resultsEl.hidden = true; });

// ---- Boot -----------------------------------------------------------------
function openFromHash() {
  const m = location.hash.match(/^#place=(.+)$/);
  if (m) selectPlace(decodeURIComponent(m[1]), { fly: true });
}
window.addEventListener('hashchange', openFromHash);

map.on('load', () => {
  const osm = findOsmSource();
  try { addTerrain(); } catch (e) { console.warn('terrain', e); }
  try { ensure3DBuildings(osm); } catch (e) { console.warn('buildings', e); }
  try { addOsmHighlights(osm); applyOsmVisibility(); } catch (e) { console.warn('poi', e); }
});
map.on('error', (e) => console.warn('map error', e?.error?.message || e));

loadPlaces()
  .then(() => { renderChips(); renderMarkers(); openFromHash(); })
  .catch((e) => { console.error(e); toast('Couldn’t load places'); });

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(console.warn));
}

window.kamandMap = map; // handy for debugging in the console
