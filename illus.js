/* Kamand Map: illustrated diorama view.
   Scenes are baked from Overture Maps + OpenStreetMap data and AWS terrain (see tools/ in the README).
   Everything is drawn on one canvas in an isometric-style projection; pins and windows are DOM on top. */
import { iconSvg, iconFor, ICONS } from './icons.js';

// ---------------------------------------------------------------- config
const CATS = {
  food:       { label: 'Food & cafés',  color: '#e0702b' },
  pharmacy:   { label: 'Medical stores', color: '#e0245e' },
  health:     { label: 'Hospitals',     color: '#d63a4a' },
  market:     { label: 'Markets & shops', color: '#c48a00' },
  stationery: { label: 'Stationery',    color: '#7a5af5' },
  transport:  { label: 'Bus stops',     color: '#0f8aa8' },
  atm:        { label: 'ATMs & banks',  color: '#1f8f6a' },
  hostel:     { label: 'Hostels',       color: '#8a4fd6' },
  academic:   { label: 'Academic',      color: '#2f6fdb' },
  sports:     { label: 'Sports',        color: '#2c9a52' },
  sight:      { label: 'Sights & temples', color: '#b0457a' },
  hotel:      { label: 'Hotels',        color: '#9a5b3c' },
  cinema:     { label: 'Cinemas',       color: '#444' },
  services:   { label: 'Fuel & services', color: '#5b6b78' },
  admin:      { label: 'Offices & gates', color: '#5b6b78' },
  other:      { label: 'Other',         color: '#607d74' },
};
const CAT_ORDER = ['food', 'pharmacy', 'market', 'stationery', 'transport', 'atm', 'health', 'hostel', 'academic', 'sports', 'sight', 'hotel', 'cinema', 'services', 'admin', 'other'];

const sceneBearing = (s) => (W < H * 0.85 && s.pbearing != null ? s.pbearing : s.bearing);
const SCENES = {
  kamand: { title: 'KAMAND', kicker: 'IIT Mandi · Kamand campus', sub: 'North and South campus, joined by the road along the Uhl and the Kataula Khad, 14 km up the valley from Mandi.', bearing: -32, pbearing: 58, tilt: 58, thumb: 'k' },
  road:   { title: 'THE ROAD', kicker: 'Kamand → Mandi · 20 km', sub: 'The Mandi–Bajaura road winds down the Uhl valley from campus to the Mandi bus stand. Drag the slider to ride it.', bearing: 28, tilt: 62, thumb: 'r' },
  mandi:  { title: 'MANDI', kicker: 'Chhoti Kashi of the hills', sub: 'Mandi town on the Beas: Seri Manch, the old temples, the markets, hospitals and the bus stand.', bearing: -12, tilt: 56, thumb: 'm' },
};

// Diorama palette (after the Panchgani poster: green tops, layered earth sides)
const PAL = {
  strata: ['#8a5a36', '#6b4429', '#4b2f1d'],
  lip: '#5f9b3b',
  greens: ['#b9e07a', '#a7d86a', '#97cf5f', '#86c556', '#77ba4f', '#69ae49', '#5ea244', '#54963f', '#4b8a3a', '#437e36'],
  water: '#3fb0e0', waterHi: '#8fd6f2', waterDeep: '#1f86b8',
  road: '#f3ecd9', roadEdge: 'rgba(60,45,30,.35)', path: 'rgba(250,244,230,.75)',
  route: '#ff6b4a',
  // weighted toward cream so towns read as warm villages, with a few coloured roofs
  bld: [['#f4ead6', '#dacdb2', '#b0a184'], ['#f4ead6', '#dacdb2', '#b0a184'], ['#f4ead6', '#dacdb2', '#b0a184'], ['#e8957a', '#c9765b', '#9e5a43'], ['#e8957a', '#c9765b', '#9e5a43'], ['#93b4dc', '#7597c2', '#59779e'], ['#f1d08d', '#d4b26e', '#a88a51'], ['#e9aebd', '#cc91a1', '#a2727f']],
  tree: ['#2f7a3a', '#3b8a3f', '#2a6b34'],
};

// ---------------------------------------------------------------- state
const $ = (s) => document.querySelector(s);
const canvas = $('#stage'), ctx = canvas.getContext('2d');
const pinsEl = $('#pins');
let W = 0, H = 0, DPR = 1;
let D = null;              // scene data
let sceneId = null;
let G = null;              // projected geometry cache
const cam = { x: 0, y: 0, zoom: 1, fit: 1, bearing: -30, tilt: 0.58, hills: 1, bld: 1.8 };
let places = [], pois = [], unplaced = null, bus = null, route = null;
const filters = new Set(CAT_ORDER);
let keyOnly = false, labelMode = 'all';
let selected = null;       // {kind:'place'|'poi', item}
let me = null;             // {lon,lat}
let journeyF = 0;
let trees = [];

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
function hash(n) { let h = 2166136261; for (let i = 0; i < n.length; i++) { h ^= n.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let s = seed >>> 0; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x6d2b79f5 >>> 0) / 4294967296); }

function toast(msg, ms = 2800) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), ms);
}

// ---------------------------------------------------------------- geo helpers
function ll2w(lon, lat) { return [(lon - D.origin[0]) * D.m[0], (lat - D.origin[1]) * D.m[1]]; }
function w2ll(x, y) { return [x / D.m[0] + D.origin[0], y / D.m[1] + D.origin[1]]; }
function levelAt(x, y) {
  const g = D.grid;
  const i = Math.round((x - g.x0) / g.dx), j = Math.round((y - g.y0) / g.dy);
  if (i < 0 || j < 0 || i >= g.w || j >= g.h) return 0;
  return g.d[j * g.w + i];
}
function pointInRing(x, y, r) {
  let inside = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const xi = r[i], yi = r[i + 1], xj = r[j], yj = r[j + 1];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function inSlab(x, y) { return D.slab.some((poly) => pointInRing(x, y, poly[0])); }
function meters(lon1, lat1, lon2, lat2) {
  const R = 6371000, r = Math.PI / 180, a = Math.sin((lat2 - lat1) * r / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin((lon2 - lon1) * r / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

// ---------------------------------------------------------------- projection
// plane coords: X = rotated x;  Y = -rotated y * tilt - z * zf
let cb = 1, sb = 0, zf = 0.8;
function setRot() {
  const b = cam.bearing * Math.PI / 180; cb = Math.cos(b); sb = Math.sin(b);
  zf = Math.sqrt(Math.max(0, 1 - cam.tilt * cam.tilt));
}
const PX = (x, y) => x * cb - y * sb;
const PY = (x, y) => -(x * sb + y * cb) * cam.tilt;
const lvZ = (l) => l * D.interval * cam.hills;
function project(x, y, z) { return [PX(x, y), PY(x, y) - z * zf]; }
function toScreen(X, Y) { return [(X - cam.x) * cam.zoom + W / 2, (Y - cam.y) * cam.zoom + H / 2]; }
function worldToScreen(x, y, z) { const [X, Y] = project(x, y, z); return toScreen(X, Y); }
function screenToPlane(sx, sy) { return [(sx - W / 2) / cam.zoom + cam.x, (sy - H / 2) / cam.zoom + cam.y]; }
function planeToWorld(X, Y) { const yr = -Y / cam.tilt; return [X * cb + yr * sb, -X * sb + yr * cb]; }

function projRing(r) {
  const out = new Float32Array(r.length);
  for (let i = 0; i < r.length; i += 2) { out[i] = PX(r[i], r[i + 1]); out[i + 1] = PY(r[i], r[i + 1]); }
  return out;
}

function buildCache() {
  setRot();
  const t0 = performance.now();
  const levels = D.levels.map((L) => ({ i: L.i, polys: L.rings.map((p) => p.map(projRing)) }));
  const slab = D.slab.map((p) => p.map(projRing));
  const water = D.water.filter((w) => w.rings && w.rings.length).map((w) => ({ l: w.l, r: (typeof w.rings[0] === 'number' ? [w.rings] : w.rings).map(projRing) }));
  const roads = D.roads.map((r) => {
    const p = r.p, n = p.length / 3, a = new Float32Array(n * 3);
    let maxL = 0;
    for (let i = 0; i < n; i++) { const x = p[i * 3], y = p[i * 3 + 1]; a[i * 3] = PX(x, y); a[i * 3 + 1] = PY(x, y); a[i * 3 + 2] = p[i * 3 + 2]; maxL = Math.max(maxL, p[i * 3 + 2]); }
    return { w: r.w, a, l: maxL };
  });
  const objs = [];
  D.bld.forEach((b, k) => {
    const r = projRing(b.r);
    let cy = 0, cx = 0; for (let i = 0; i < r.length; i += 2) { cx += r[i]; cy += r[i + 1]; }
    cx /= r.length / 2; cy /= r.length / 2;
    objs.push({ t: 'b', r, l: b.l, h: b.h, c: PAL.bld[(hash(String(k * 7 + b.r[0])) % PAL.bld.length)], d: cy });
  });
  for (const t of trees) objs.push({ t: 't', X: PX(t.x, t.y), Y: PY(t.x, t.y), l: t.l, s: t.s, c: t.c, d: PY(t.x, t.y) });
  objs.sort((a, b) => a.d - b.d);
  const byLevel = new Map();
  const push = (l, k, v) => { if (!byLevel.has(l)) byLevel.set(l, { water: [], roads: [] }); byLevel.get(l)[k].push(v); };
  water.forEach((w) => push(w.l, 'water', w));
  roads.forEach((r) => push(r.l, 'roads', r));
  let routeP = null;
  if (route && sceneId === 'road') routeP = route.w.map(([x, y]) => [PX(x, y), PY(x, y), levelAt(x, y)]);
  G = { levels, slab, byLevel, objs, routeP, maxL: Math.max(0, ...D.levels.map((l) => l.i)) };
  G.ms = performance.now() - t0;
}

// ---------------------------------------------------------------- drawing
function ringPath(r, dz) {
  ctx.moveTo(r[0], r[1] - dz);
  for (let i = 2; i < r.length; i += 2) ctx.lineTo(r[i], r[i + 1] - dz);
  ctx.closePath();
}
function signedArea(r) { let a = 0; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) a += r[j] * r[i + 1] - r[i] * r[j + 1]; return a; }
// Draw the visible (front-facing) side walls of a prism between z0 and z1.
function walls(r, z0, z1, colLeft, colRight) {
  const o = signedArea(r) > 0 ? 1 : -1;
  const d0 = z0 * zf, d1 = z1 * zf;
  const n = r.length / 2;
  ctx.beginPath(); const pathR = colRight ? new Path2D() : null;
  for (let k = 0; k < n; k++) {
    const i = k * 2, j = ((k + 1) % n) * 2;
    const dx = r[j] - r[i], dy = r[j + 1] - r[i + 1];
    const ny = o > 0 ? -dx : dx; // outward normal y
    if (ny <= 0) continue;
    const nx = o > 0 ? dy : -dy;
    const p = (pathR && nx > 0) ? pathR : null;
    if (p) { p.moveTo(r[i], r[i + 1] - d1); p.lineTo(r[j], r[j + 1] - d1); p.lineTo(r[j], r[j + 1] - d0); p.lineTo(r[i], r[i + 1] - d0); p.closePath(); }
    else { ctx.moveTo(r[i], r[i + 1] - d1); ctx.lineTo(r[j], r[j + 1] - d1); ctx.lineTo(r[j], r[j + 1] - d0); ctx.lineTo(r[i], r[i + 1] - d0); ctx.closePath(); }
  }
  ctx.fillStyle = colLeft; ctx.fill();
  if (pathR) { ctx.fillStyle = colRight; ctx.fill(pathR); }
}

function greenFor(i) {
  const n = Math.max(1, G.maxL);
  return PAL.greens[Math.min(PAL.greens.length - 1, Math.floor((i / n) * (PAL.greens.length - 1)))];
}
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(Math.round(((n >> 16) & 255) * f), 0, 255), g = clamp(Math.round(((n >> 8) & 255) * f), 0, 255), b = clamp(Math.round((n & 255) * f), 0, 255);
  return `rgb(${r},${g},${b})`;
}

function drawRoads(list, pass) {
  for (const r of list) {
    const a = r.a;
    const base = [0, 3.5, 5.5, 8, 10.5, 13][r.w] || 3;
    ctx.beginPath();
    for (let i = 0; i < a.length; i += 3) {
      const y = a[i + 1] - lvZ(a[i + 2]) * zf;
      if (i === 0) ctx.moveTo(a[i], y); else ctx.lineTo(a[i], y);
    }
    if (r.w === 0) {
      if (pass !== 1) continue;
      ctx.setLineDash([3 / cam.zoom * 2, 3 / cam.zoom * 2]);
      ctx.lineWidth = Math.max(1.5, 1.2 / cam.zoom); ctx.strokeStyle = PAL.path; ctx.stroke(); ctx.setLineDash([]);
      continue;
    }
    const wpx = Math.max(base, (r.w >= 4 ? 3.2 : r.w >= 2 ? 2 : 1.3) / cam.zoom);
    if (pass === 0) { ctx.lineWidth = wpx + Math.max(2, 1.6 / cam.zoom); ctx.strokeStyle = PAL.roadEdge; ctx.stroke(); }
    else { ctx.lineWidth = wpx; ctx.strokeStyle = r.w >= 3 ? PAL.road : 'rgba(243,236,217,.85)'; ctx.stroke(); }
  }
}

function drawWater(list) {
  for (const w of list) {
    const z = lvZ(w.l);
    ctx.beginPath(); for (const r of w.r) ringPath(r, z * zf);
    ctx.fillStyle = PAL.water; ctx.fill('evenodd');
    ctx.lineWidth = Math.max(1.5, 1.4 / cam.zoom); ctx.strokeStyle = PAL.waterHi; ctx.stroke();
  }
}

function drawObj(o) {
  if (o.t === 'b') {
    const z0 = lvZ(o.l), z1 = z0 + o.h * cam.bld;
    walls(o.r, z0, z1, o.c[1], o.c[2]);
    ctx.beginPath(); ringPath(o.r, z1 * zf); ctx.fillStyle = o.c[0]; ctx.fill();
    ctx.lineWidth = Math.max(.6, .5 / cam.zoom); ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.stroke();
  } else {
    const z = lvZ(o.l) * zf, s = o.s, X = o.X, Y = o.Y - z;
    const trunk = s * 0.9 * zf + 1;
    ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.beginPath(); ctx.ellipse(X + s * .3, Y, s * .9, s * .9 * cam.tilt, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5a3a22'; ctx.fillRect(X - s * .12, Y - trunk, s * .24, trunk);
    ctx.fillStyle = o.c; ctx.beginPath(); ctx.arc(X, Y - trunk - s * .55, s * .78, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.16)'; ctx.beginPath(); ctx.arc(X - s * .25, Y - trunk - s * .8, s * .32, 0, Math.PI * 2); ctx.fill();
  }
}

function render() {
  if (!G) return;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.setTransform(cam.zoom * DPR, 0, 0, cam.zoom * DPR, (W / 2 - cam.x * cam.zoom) * DPR, (H / 2 - cam.y * cam.zoom) * DPR);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const stratumH = Math.max(18, D.interval * 1.1) * Math.max(cam.hills, .35);
  // ground shadow
  ctx.save(); ctx.filter = `blur(${Math.round(16 * DPR)}px)`;
  ctx.fillStyle = 'rgba(0,0,0,.45)';
  for (const p of G.slab) { ctx.beginPath(); ringPath(p[0], -stratumH * 3.6 * zf - 18 / cam.zoom); ctx.fill(); }
  ctx.restore();
  // slab strata (earth layers)
  for (const p of G.slab) {
    for (let k = 2; k >= 0; k--) walls(p[0], -stratumH * (k + 1), -stratumH * k, PAL.strata[k], shade(PAL.strata[k], .82));
    walls(p[0], -stratumH * .22, 0, PAL.lip, shade(PAL.lip, .85));
    ctx.beginPath(); for (const r of p) ringPath(r, 0); ctx.fillStyle = PAL.greens[0]; ctx.fill('evenodd');
  }
  const L0 = G.byLevel.get(0);
  if (L0) { drawWater(L0.water); drawRoads(L0.roads, 0); drawRoads(L0.roads, 1); }
  for (const L of G.levels) {
    const z0 = lvZ(L.i - 1), z1 = lvZ(L.i), g = greenFor(L.i);
    for (const p of L.polys) walls(p[0], z0, z1, shade(g, .72), shade(g, .58));
    ctx.beginPath(); for (const p of L.polys) for (const r of p) ringPath(r, z1 * zf);
    ctx.fillStyle = g; ctx.fill('evenodd');
    const it = G.byLevel.get(L.i);
    if (it) { drawWater(it.water); drawRoads(it.roads, 0); drawRoads(it.roads, 1); }
  }
  // journey route (dashed, PR13 / Dundee style)
  if (G.routeP) {
    ctx.beginPath();
    G.routeP.forEach(([X, Y, l], i) => { const y = Y - lvZ(l) * zf; i ? ctx.lineTo(X, y) : ctx.moveTo(X, y); });
    ctx.setLineDash([10 / cam.zoom, 8 / cam.zoom]); ctx.lineWidth = Math.max(4, 3 / cam.zoom); ctx.strokeStyle = PAL.route; ctx.stroke(); ctx.setLineDash([]);
  }
  // buildings + trees, far to near
  const minArea = 2.2 / (cam.zoom * cam.zoom);
  for (const o of G.objs) drawObj(o);
  // labels (screen space)
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  for (const lb of D.labels) {
    const [sx, sy] = worldToScreen(lb.x, lb.y, lvZ(lb.l));
    if (sx < -200 || sx > W + 200 || sy < -50 || sy > H + 50) continue;
    if (lb.k === 'area') {
      ctx.font = `${Math.round(clamp(18 + cam.zoom / cam.fit * 6, 22, 44))}px 'Bebas Neue', sans-serif`;
      ctx.letterSpacing = '4px'; ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(20,14,10,.55)'; ctx.fillText(lb.t, sx + 2, sy + 2);
      ctx.fillStyle = '#fff8ea'; ctx.fillText(lb.t, sx, sy);
    } else if (cam.zoom > cam.fit * 1.25) {
      ctx.font = lb.k === 'water' ? 'italic 600 13px system-ui, sans-serif' : '600 12px system-ui, sans-serif';
      ctx.letterSpacing = '2px'; ctx.textAlign = 'center';
      ctx.lineWidth = 3; ctx.strokeStyle = lb.k === 'water' ? 'rgba(10,60,90,.6)' : 'rgba(20,40,10,.55)'; ctx.strokeText(lb.t, sx, sy);
      ctx.fillStyle = lb.k === 'water' ? '#dff6ff' : '#f6ffe8'; ctx.fillText(lb.t, sx, sy);
    }
  }
  ctx.letterSpacing = '0px';
  updatePins();
}

// Fast path while dragging/zooming: redraw from a snapshot when a full render is slow.
let snap = null, snapCam = null, lastFullMs = 0, idleT = 0, rafPending = false;
function requestRender(mode = 'full') {
  if (mode === 'move' && lastFullMs > 22) {
    if (!snap) { snap = document.createElement('canvas'); }
    if (!snapCam) { snap.width = canvas.width; snap.height = canvas.height; snap.getContext('2d').drawImage(canvas, 0, 0); snapCam = { ...cam }; }
    if (!rafPending) { rafPending = true; requestAnimationFrame(() => { rafPending = false; drawSnap(); }); }
    clearTimeout(idleT); idleT = setTimeout(() => { snapCam = null; full(); }, 140);
    return;
  }
  snapCam = null;
  if (!rafPending) { rafPending = true; requestAnimationFrame(() => { rafPending = false; full(); }); }
}
function full() { const t = performance.now(); render(); lastFullMs = performance.now() - t; }
function drawSnap() {
  const s = cam.zoom / snapCam.zoom;
  // plane point at canvas center of snapshot maps to new screen
  const ox = (snapCam.x - cam.x) * cam.zoom + W / 2 - (W / 2) * s, oy = (snapCam.y - cam.y) * cam.zoom + H / 2 - (H / 2) * s;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(s, 0, 0, s, ox * DPR, oy * DPR);
  ctx.drawImage(snap, 0, 0);
  updatePins();
}

// ---------------------------------------------------------------- camera
function zoomBounds() { return [cam.fit * 0.55, cam.fit * 14]; }
function setZoom(z, sx = W / 2, sy = H / 2) {
  const [a, b] = zoomBounds(); z = clamp(z, a, b);
  const [px, py] = screenToPlane(sx, sy);
  cam.zoom = z;
  cam.x = px - (sx - W / 2) / z; cam.y = py - (sy - H / 2) / z;
  syncZoomSlider();
}
function lookAtWorld(x, y, z = 0) { const [X, Y] = project(x, y, z); cam.x = X; cam.y = Y; }
function centerWorld() { const [x, y] = planeToWorld(cam.x, cam.y); return [x, y]; }
function setView(bearing, tilt) {
  const [x, y] = centerWorld();
  if (bearing != null) cam.bearing = ((bearing + 540) % 360) - 180;
  if (tilt != null) cam.tilt = tilt;
  buildCache(); lookAtWorld(x, y); syncViewSliders(); requestRender();
}
function fitScene() {
  setRot();
  let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
  for (const p of D.slab) { const r = p[0]; for (let i = 0; i < r.length; i += 2) { const X = PX(r[i], r[i + 1]), Y = PY(r[i], r[i + 1]); minX = Math.min(minX, X); maxX = Math.max(maxX, X); minY = Math.min(minY, Y); maxY = Math.max(maxY, Y); } }
  const zTop = lvZ(G ? G.maxL : 10) * zf;
  minY -= zTop * 0.6;
  const padT = 110, padB = 120;
  cam.fit = Math.min((W - 60) / (maxX - minX), (H - padT - padB) / (maxY - minY + 40));
  cam.zoom = cam.fit;
  cam.x = (minX + maxX) / 2; cam.y = (minY + maxY) / 2 + (padT - padB) / 2 / cam.zoom * -1;
  syncZoomSlider();
}
let anim = null;
function flyTo(x, y, z, zoom, ms = 900) {
  cancelAnimationFrame(anim);
  const [X, Y] = project(x, y, z);
  const s = { x: cam.x, y: cam.y, z: cam.zoom }, t0 = performance.now();
  const e = (t) => 1 - Math.pow(1 - t, 3);
  const step = (now) => {
    const t = Math.min(1, (now - t0) / ms), k = e(t);
    cam.x = lerp(s.x, X, k); cam.y = lerp(s.y, Y, k); cam.zoom = Math.exp(lerp(Math.log(s.z), Math.log(zoom), k));
    syncZoomSlider(); requestRender(t < 1 ? 'move' : 'full');
    if (t < 1) anim = requestAnimationFrame(step);
  };
  anim = requestAnimationFrame(step);
}

// ---------------------------------------------------------------- pins
const pinNodes = new Map();
function placeVisible(p) {
  if (keyOnly && !p.key) return false;
  return filters.has(p.category) || (p.key && keyOnly);
}
function sceneItems() {
  const out = [];
  for (const p of places) if (p._in && placeVisible(p)) out.push({ kind: 'place', it: p });
  if (!keyOnly) for (const q of pois) if (q._in && filters.has(q.c)) out.push({ kind: 'poi', it: q });
  return out;
}
function nodeFor(key, make) {
  let n = pinNodes.get(key);
  if (!n) { n = make(); n.dataset.key = key; pinsEl.appendChild(n); pinNodes.set(key, n); }
  n._seen = true; return n;
}
let keyNumbers = new Map();
function updatePins() {
  if (!D) return;
  for (const n of pinNodes.values()) n._seen = false;
  const zr = cam.zoom / cam.fit;
  const medals = [];
  const items = sceneItems();
  for (const { kind, it } of items) {
    const z = lvZ(it._l) + 2;
    const [sx, sy] = worldToScreen(it._x, it._y, z);
    if (sx < -80 || sx > W + 80 || sy < -80 || sy > H + 120) continue;
    const isSel = selected && selected.it === it;
    if (kind === 'place') {
      const num = keyNumbers.get(it.id);
      if (it.key || zr > 1.25 || isSel) {
        const n = nodeFor('p:' + it.id, () => {
          const el = document.createElement('button'); el.className = 'pin'; el.setAttribute('aria-label', it.name);
          const col = it.key ? '#e2483d' : CATS[it.category]?.color || '#e2483d';
          el.innerHTML = `<svg class="pin-drop" viewBox="0 0 30 38"><path d="M15 37C15 37 2 23.5 2 14.5a13 13 0 0 1 26 0C28 23.5 15 37 15 37z" fill="${col}" stroke="#fff" stroke-width="2"/></svg>` +
            (num ? `<span class="pin-num">${num}</span>` : `<svg class="pin-ic" viewBox="0 0 24 24"><path d="${ICONS[iconFor(it.category, it.name)]}"/></svg>`);
          el.onclick = (e) => { e.stopPropagation(); select('place', it); };
          return el;
        });
        n.style.transform = `translate(${sx}px, ${sy}px) translate(-50%, -100%)`;
        n.classList.toggle('sel', isSel);
        n.style.zIndex = isSel ? 5 : it.key ? 3 : 2;
        if (it.key && zr < 5.5) medals.push({ it, sx, sy });
        if (zr > 2.2 && labelMode === 'all' && !it.key) label('pl:' + it.id, it.name, sx, sy + 2);
      } else {
        dot('p:' + it.id, it, it.category, sx, sy, zr < 0.9, isSel, () => select('place', it));
      }
    } else {
      if (zr < 1.8 && !isSel) continue;
      dot('o:' + it.i, it, it.c, sx, sy, zr < 3, isSel, () => select('poi', it));
      if (zr > 5 && labelMode === 'all') label('ol:' + it.i, it.n, sx, sy + 8);
    }
  }
  // Panchgani-style medals for key places, with simple collision avoidance
  const placed = [];
  const R = 58;
  for (const m of medals) {
    const ox = m.sx < W * 0.5 ? -62 : 62, oy = -86;
    const cx = m.sx + ox, cy = m.sy + oy;
    if (placed.some((p) => Math.hypot(p[0] - cx, p[1] - cy) < R * 1.8)) continue;
    if (cx < 50 || cx > W - 50 || cy < 140 || cy > H - 90) continue;
    placed.push([cx, cy]);
    const it = m.it;
    const n = nodeFor('m:' + it.id, () => {
      const el = document.createElement('button'); el.className = 'medal'; el.setAttribute('aria-label', it.name);
      const id = 'arc' + hash(it.id);
      let name = it.name.replace(/\s*\(.*?\)/, '').replace(/^IIT Mandi\s+/i, '').toUpperCase();
      if (name.length > 24) name = name.slice(0, 23) + '…';
      const fs = Math.min(15, 160 / (name.length * 0.56)).toFixed(1);
      el.innerHTML = `<svg viewBox="0 0 112 112"><path class="lead"/><circle class="ring" cx="56" cy="56" r="34"/>
        <g transform="translate(38 38) scale(1.5)" class="ico"><path d="${ICONS[iconFor(it.category, it.name)]}"/></g>
        <defs><path id="${id}" d="M 14.7 71 A 44 44 0 1 1 97.3 71"/></defs>
        <text style="font-size:${fs}px"><textPath href="#${id}" startOffset="50%" text-anchor="middle">${esc(name)}</textPath></text></svg>`;
      el.onclick = (e) => { e.stopPropagation(); select('place', it); };
      return el;
    });
    n.style.transform = `translate(${cx}px, ${cy}px) translate(-50%, -50%)`;
    n.querySelector('.lead').setAttribute('d', `M ${56 - ox * 0.62} ${56 - oy * 0.62 - 20} L ${56 - ox * 0.33} ${56 - oy * 0.33}`);
  }
  // me + live buses + journey marker
  if (me) {
    const [x, y] = ll2w(me.lon, me.lat);
    if (inSlab(x, y)) { const [sx, sy] = worldToScreen(x, y, lvZ(levelAt(x, y))); const n = nodeFor('me', () => { const e = document.createElement('div'); e.className = 'me'; return e; }); n.style.left = sx + 'px'; n.style.top = sy + 'px'; }
  }
  if (sceneId === 'road' && route) {
    const [x, y] = routePoint(journeyF);
    const [sx, sy] = worldToScreen(x, y, lvZ(levelAt(x, y)) + 4);
    const n = nodeFor('journey', () => { const e = document.createElement('div'); e.className = 'busmark'; e.innerHTML = '<div>YOU · ▲</div>'; return e; });
    n.style.left = sx + 'px'; n.style.top = sy + 'px';
    for (const b of liveBuses()) {
      const [bx, by] = routePoint(b.f);
      const [qx, qy] = worldToScreen(bx, by, lvZ(levelAt(bx, by)) + 4);
      const nb = nodeFor('bus:' + b.id, () => { const e = document.createElement('div'); e.className = 'busmark'; return e; });
      nb.innerHTML = `<div>🚌 ${esc(b.label)}</div>`; nb.style.left = qx + 'px'; nb.style.top = qy + 'px';
    }
  }
  for (const [k, n] of pinNodes) if (!n._seen) { n.remove(); pinNodes.delete(k); }
  positionPopover();
}
function dot(key, it, cat, sx, sy, tiny, sel, onClick) {
  const n = nodeFor(key + (tiny ? ':t' : ''), () => {
    const el = document.createElement('button'); el.className = 'dot' + (tiny ? ' tiny' : '');
    el.style.background = CATS[cat]?.color || '#777';
    el.setAttribute('aria-label', it.name || it.n);
    el.innerHTML = iconSvg(iconFor(cat, it.name || it.n));
    el.onclick = (e) => { e.stopPropagation(); onClick(); };
    return el;
  });
  n.style.transform = `translate(${sx}px, ${sy}px) translate(-50%, -50%)${sel ? ' scale(1.3)' : ''}`;
}
function label(key, text, sx, sy) {
  const n = nodeFor(key, () => { const e = document.createElement('div'); e.className = 'plabel'; e.textContent = text; return e; });
  n.style.transform = `translate(${sx}px, ${sy}px) translate(-50%, 0)`;
}

// ---------------------------------------------------------------- selection popover
const pop = $('#popover'), popBody = $('#pop-body');
function select(kind, it, { fly = false } = {}) {
  selected = { kind, it };
  const isPlace = kind === 'place';
  const cat = isPlace ? it.category : it.c;
  const c = CATS[cat] || CATS.other;
  const name = isPlace ? it.name : it.n;
  const [lon, lat] = isPlace ? it.lnglat : [it.x, it.y];
  const walk = isPlace && ['North Campus', 'South Campus', 'Kamand'].includes(it.area);
  const dist = me ? meters(me.lon, me.lat, lon, lat) : null;
  const tags = [];
  if (isPlace && !it.verified) tags.push('<span class="tag warn">Approx. location</span>');
  if (!isPlace) tags.push('<span class="tag">From Overture Maps</span>');
  if (dist != null) tags.push(`<span class="tag">${dist < 1000 ? Math.round(dist) + ' m away' : (dist / 1000).toFixed(1) + ' km away'}</span>`);
  if (isPlace && keyNumbers.get(it.id)) tags.unshift(`<span class="tag">#${keyNumbers.get(it.id)} on the key</span>`);
  popBody.innerHTML = `
    <div class="pop-head"><span class="pop-ic" style="background:${c.color}">${iconSvg(iconFor(cat, name))}</span>
      <div><h3>${esc(name)}</h3><small>${esc(c.label)}${isPlace && it.area ? ' · ' + esc(it.area) : ''}</small></div></div>
    ${isPlace && it.description ? `<p class="pop-desc">${esc(it.description)}</p>` : ''}
    <div class="pop-meta">${tags.join('')}</div>
    <div class="pop-actions">
      <a class="btn primary" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}&travelmode=${walk ? 'walking' : 'driving'}">Directions</a>
      <button class="btn" id="pop-share">Share</button>
      ${isPlace ? `<a class="btn" href="live.html#place=${encodeURIComponent(it.id)}" title="Open in the live 3D map">3D map</a>` : ''}
    </div>`;
  $('#pop-share').onclick = () => share(name, isPlace ? `#${sceneId}/${it.id}` : `#${sceneId}`);
  pop.hidden = false;
  pop.style.animation = 'none'; void pop.offsetWidth; pop.style.animation = '';
  if (isPlace) history.replaceState(null, '', `#${sceneId}/${it.id}`);
  if (fly) flyTo(it._x, it._y, lvZ(it._l), Math.max(cam.zoom, cam.fit * 3));
  requestRender('full');
}
function deselect() {
  if (!selected) return;
  selected = null; pop.classList.add('closing');
  setTimeout(() => { pop.hidden = true; pop.classList.remove('closing'); }, 180);
  history.replaceState(null, '', `#${sceneId}`);
  requestRender('full');
}
function positionPopover() {
  if (!selected || pop.hidden) return;
  const it = selected.it;
  const [sx, sy] = worldToScreen(it._x, it._y, lvZ(it._l) + 2);
  const w = pop.offsetWidth, h = pop.offsetHeight;
  const anchorY = sy - 44;
  let below = anchorY - h - 14 < 70;
  let top = below ? sy + 14 : anchorY - h - 14;
  let left = clamp(sx - w / 2, 12, W - w - 12);
  pop.classList.toggle('below', below);
  pop.style.left = left + 'px'; pop.style.top = clamp(top, 12, H - h - 12) + 'px';
  const ax = clamp(sx - left, 22, w - 22);
  pop.style.setProperty('--ax', ax + 'px');
  pop.style.setProperty('--ox', ax + 'px'); pop.style.setProperty('--oy', below ? '0%' : '100%');
}
$('#pop-close').onclick = deselect;
async function share(title, hashPart) {
  const url = location.origin + location.pathname + hashPart;
  try { if (navigator.share) { await navigator.share({ title, text: `Meet me at ${title}`, url }); return; } await navigator.clipboard.writeText(url); toast('Link copied'); }
  catch (e) { if (e.name !== 'AbortError') toast(url, 6000); }
}

// ---------------------------------------------------------------- menus (melt-in popovers anchored to buttons)
const menus = [];
function anchorMenu(menu, btn, align = 'right') {
  const r = btn.getBoundingClientRect();
  menu.hidden = false;
  const w = menu.offsetWidth;
  let left = align === 'left' ? r.left : r.right - w;
  left = clamp(left, 12, W - w - 12);
  menu.style.left = left + 'px'; menu.style.top = (r.bottom + 12) + 'px';
  const ax = clamp(r.left + r.width / 2 - left - 9, 14, w - 30);
  menu.style.setProperty('--ax', ax + 'px'); menu.style.setProperty('--ox', (ax + 9) + 'px'); menu.style.setProperty('--oy', '0%');
}
function closeMenu(menu, btn) {
  if (menu.hidden) return;
  menu.classList.add('closing'); btn?.setAttribute('aria-expanded', 'false');
  setTimeout(() => { menu.hidden = true; menu.classList.remove('closing'); }, 190);
}
function toggleMenu(menu, btn, align, onOpen) {
  const open = menu.hidden;
  for (const [m, b] of menus) if (m !== menu) closeMenu(m, b);
  if (open) { onOpen?.(); anchorMenu(menu, btn, align); btn.setAttribute('aria-expanded', 'true'); }
  else closeMenu(menu, btn);
}
function regMenu(menu, btn) { menus.push([menu, btn]); }
document.addEventListener('pointerdown', (e) => {
  for (const [m, b] of menus) if (!m.hidden && !m.contains(e.target) && !b.contains(e.target)) closeMenu(m, b);
  const dl = $('#day-list'); if (!dl.hidden && !$('#day-dd').contains(e.target)) { dl.hidden = true; $('#day-btn').setAttribute('aria-expanded', 'false'); }
});

// scene menu
const sceneMenu = $('#scene-menu'), sceneBtn = $('#scene-btn');
regMenu(sceneMenu, sceneBtn);
const THUMBS = {
  k: '<svg viewBox="0 0 56 44"><path d="M4 30 18 16l10 8 8-6 16 12z" fill="#2c6e31"/><path d="M6 34c10-4 20 2 44-4" stroke="#f3ecd9" stroke-width="3" fill="none"/><path d="M30 6v14" stroke="#3fb0e0" stroke-width="3"/></svg>',
  r: '<svg viewBox="0 0 56 44"><path d="M8 38C20 30 14 20 28 18S40 8 50 6" stroke="#f3ecd9" stroke-width="4" fill="none"/><path d="M8 38C20 30 14 20 28 18S40 8 50 6" stroke="#ff6b4a" stroke-width="2" stroke-dasharray="3 3" fill="none"/></svg>',
  m: '<svg viewBox="0 0 56 44"><g fill="#6f8fdc"><rect x="10" y="20" width="8" height="10"/><rect x="21" y="16" width="7" height="14" fill="#8f74d6"/><rect x="31" y="22" width="9" height="8" fill="#d48aba"/></g><path d="M2 36c14-6 30 4 52-6" stroke="#3fb0e0" stroke-width="4" fill="none"/></svg>',
  l: '<svg viewBox="0 0 56 44"><rect width="56" height="44" fill="#d9e7d0"/><path d="M0 30 20 18l14 8 22-12" stroke="#fff" stroke-width="3" fill="none"/><circle cx="34" cy="20" r="4" fill="#e2483d"/></svg>',
};
function renderSceneMenu() {
  $('#scene-items').innerHTML = Object.entries(SCENES).map(([id, s]) =>
    `<button class="scene-item" data-scene="${id}" aria-current="${id === sceneId}"><span class="thumb">${THUMBS[s.thumb]}</span><span><b>${s.title}</b><small>${esc(s.kicker)}</small></span></button>`).join('') +
    `<a class="scene-item" href="live.html" style="color:inherit;text-decoration:none"><span class="thumb">${THUMBS.l}</span><span><b>LIVE 3D MAP</b><small>Real streets, terrain &amp; every shop from OpenStreetMap</small></span></a>`;
  $('#scene-items').querySelectorAll('[data-scene]').forEach((b) => (b.onclick = () => { closeMenu(sceneMenu, sceneBtn); loadScene(b.dataset.scene); }));
}
sceneBtn.onclick = () => toggleMenu(sceneMenu, sceneBtn, 'left', renderSceneMenu);

// filter menu
const filterMenu = $('#filter-menu'), filterBtn = $('#filter-btn');
regMenu(filterMenu, filterBtn);
function renderFilterMenu() {
  const counts = {};
  for (const p of places) if (p._in) counts[p.category] = (counts[p.category] || 0) + 1;
  for (const q of pois) if (q._in) counts[q.c] = (counts[q.c] || 0) + 1;
  $('#filter-items').innerHTML = CAT_ORDER.filter((k) => counts[k]).map((k) =>
    `<button class="fchip" data-cat="${k}" aria-pressed="${!keyOnly && filters.has(k)}"><span class="ic" style="background:${CATS[k].color}">${iconSvg(iconFor(k))}</span>${esc(CATS[k].label)}<em>${counts[k]}</em></button>`).join('');
  $('#filter-items').querySelectorAll('.fchip').forEach((b) => (b.onclick = () => {
    const k = b.dataset.cat;
    if (keyOnly) { keyOnly = false; filters.clear(); filters.add(k); }
    else if (filters.has(k)) filters.delete(k); else filters.add(k);
    renderFilterMenu(); updateFilterBadge(); requestRender('full');
  }));
}
function updateFilterBadge() {
  const b = $('#filter-count');
  const n = keyOnly ? 0 : CAT_ORDER.length - filters.size;
  b.hidden = !(keyOnly || n > 0); b.textContent = keyOnly ? '★' : String(filters.size);
}
filterBtn.onclick = () => toggleMenu(filterMenu, filterBtn, 'right', renderFilterMenu);
$('#filter-all').onclick = () => { keyOnly = false; CAT_ORDER.forEach((k) => filters.add(k)); renderFilterMenu(); updateFilterBadge(); requestRender('full'); };
$('#filter-none').onclick = () => { keyOnly = true; renderFilterMenu(); updateFilterBadge(); requestRender('full'); };

// view menu with sliders
const viewMenu = $('#view-menu'), viewBtn = $('#view-btn');
regMenu(viewMenu, viewBtn);
viewBtn.onclick = () => toggleMenu(viewMenu, viewBtn, 'right', syncViewSliders);
function paintRange(el) { const p = (el.value - el.min) / (el.max - el.min) * 100; el.style.setProperty('--p', p + '%'); }
function syncViewSliders() {
  const set = (id, v, o, txt) => { const el = $(id); el.value = v; paintRange(el); $(o).textContent = txt; };
  set('#s-rot', Math.round(cam.bearing), '#o-rot', `${Math.round(cam.bearing)}°`);
  set('#s-tilt', Math.round(cam.tilt * 100), '#o-tilt', cam.tilt > .97 ? 'top-down' : `${Math.round(Math.asin(cam.tilt) * 180 / Math.PI)}°`);
  set('#s-hills', Math.round(cam.hills * 100), '#o-hills', `${cam.hills.toFixed(1)}×`);
  set('#s-bld', Math.round(cam.bld * 100), '#o-bld', `${cam.bld.toFixed(1)}×`);
  $('#compass').style.transform = `rotate(${-cam.bearing}deg)`;
}
$('#s-rot').oninput = (e) => { paintRange(e.target); setView(+e.target.value, null); };
$('#s-tilt').oninput = (e) => { paintRange(e.target); setView(null, +e.target.value / 100); };
$('#s-hills').oninput = (e) => { paintRange(e.target); cam.hills = +e.target.value / 100; syncViewSliders(); requestRender(); };
$('#s-bld').oninput = (e) => { paintRange(e.target); cam.bld = +e.target.value / 100; syncViewSliders(); requestRender(); };
$('#view-reset').onclick = () => { const s = SCENES[sceneId]; cam.hills = 1; cam.bld = 1.8; cam.bearing = sceneBearing(s); cam.tilt = s.tilt / 100; buildCache(); fitScene(); syncViewSliders(); requestRender(); };
viewMenu.querySelectorAll('[data-labels]').forEach((b) => (b.onclick = () => {
  labelMode = b.dataset.labels; viewMenu.querySelectorAll('[data-labels]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); requestRender('full');
}));

// zoom rail
const zs = $('#s-zoom');
function syncZoomSlider() {
  const [a, b] = zoomBounds();
  zs.value = (Math.log(cam.zoom / a) / Math.log(b / a)) * 100; paintRange(zs);
}
zs.oninput = () => { const [a, b] = zoomBounds(); paintRange(zs); setZoom(a * Math.pow(b / a, zs.value / 100)); requestRender('move'); };
$('#zoom-in').onclick = () => zoomAnim(cam.zoom * 1.6);
$('#zoom-out').onclick = () => zoomAnim(cam.zoom / 1.6);
$('#compass').onclick = () => { const s = SCENES[sceneId]; setView(sceneBearing(s), null); };
function zoomAnim(z) { const [x, y] = centerWorld(); const [a, b] = zoomBounds(); flyTo(x, y, 0, clamp(z, a, b), 350); }

// ---------------------------------------------------------------- search
const searchEl = $('#search'), resultsEl = $('#results'), resultsList = $('#results-list');
regMenu(resultsEl, $('#search-box'));
$('#search-box').onclick = () => searchEl.focus();
const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^\w\s]/g, ' ');
let hits = [], hitIdx = 0;
function doSearch() {
  const q = norm(searchEl.value).trim();
  if (!q) { closeMenu(resultsEl, $('#search-box')); return; }
  const terms = q.split(/\s+/);
  const score = (hay, name) => { let s = 0; for (const t of terms) { if (!hay.includes(t)) return -1; s += name.startsWith(t) ? 3 : name.includes(t) ? 2 : 1; } return s; };
  const res = [];
  for (const p of places) { const s = score(p._s, norm(p.name)); if (s >= 0) res.push({ s: s + (p._in ? 1 : 0) + (p.key ? 1 : 0), kind: 'place', it: p }); }
  for (const q2 of pois) { const s = score(q2._s, norm(q2.n)); if (s >= 0) res.push({ s: s - 0.5, kind: 'poi', it: q2 }); }
  for (const [n, a] of unplaced?.items || []) { const s = score(norm(n + ' ' + a), norm(n)); if (s >= 0) res.push({ s: s - 1, kind: 'unplaced', it: { n, a } }); }
  res.sort((a, b) => b.s - a.s);
  hits = res.slice(0, 14); hitIdx = 0;
  resultsList.innerHTML = hits.length ? hits.map((h, i) => {
    if (h.kind === 'unplaced') return `<div class="result" data-i="${i}"><span class="ic" style="background:#555">${iconSvg('pin')}</span><span><strong>${esc(h.it.n)}</strong><small>${esc(h.it.a)} campus · not pinned yet</small></span></div>`;
    const cat = h.kind === 'place' ? h.it.category : h.it.c, nm = h.kind === 'place' ? h.it.name : h.it.n;
    const where = h.kind === 'place' ? h.it.area : sceneOfPoi(h.it);
    return `<button class="result${i === 0 ? ' active' : ''}" data-i="${i}"><span class="ic" style="background:${CATS[cat]?.color}">${iconSvg(iconFor(cat, nm))}</span><span><strong>${esc(nm)}</strong><small>${esc(CATS[cat]?.label)}${where ? ' · ' + esc(where) : ''}</small></span></button>`;
  }).join('') : `<div class="result-empty">Nothing called “${esc(searchEl.value)}” yet.</div>`;
  if (resultsEl.hidden) { anchorMenu(resultsEl, $('#search-box'), 'right'); }
}
function sceneOfPoi(q) { return q._scene ? SCENES[q._scene].title[0] + SCENES[q._scene].title.slice(1).toLowerCase() : ''; }
searchEl.addEventListener('input', doSearch);
searchEl.addEventListener('focus', () => searchEl.value && doSearch());
searchEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { const b = resultsList.querySelector(`[data-i="${hitIdx}"]`); b?.click(); }
  if (e.key === 'Escape') { searchEl.value = ''; closeMenu(resultsEl); searchEl.blur(); }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { hitIdx = clamp(hitIdx + (e.key === 'ArrowDown' ? 1 : -1), 0, hits.length - 1); resultsList.querySelectorAll('.result').forEach((r) => r.classList.toggle('active', +r.dataset.i === hitIdx)); e.preventDefault(); }
});
resultsList.addEventListener('click', async (e) => {
  const b = e.target.closest('.result'); if (!b) return;
  const h = hits[+b.dataset.i];
  if (h.kind === 'unplaced') { toast('Not pinned yet. Long-press the map where it is to grab its coordinates.'); return; }
  closeMenu(resultsEl); searchEl.blur();
  const target = h.kind === 'place' ? h.it._scene : h.it._scene;
  if (!target) { // outside all scenes: open the live map
    if (h.kind === 'place') location.href = `live.html#place=${encodeURIComponent(h.it.id)}`; return;
  }
  if (target !== sceneId) await loadScene(target);
  select(h.kind, h.it, { fly: true });
});

// ---------------------------------------------------------------- key drawer
function openDrawer(id, btn) {
  for (const d of ['key-drawer', 'bus-drawer']) if (d !== id) closeDrawer(d);
  const el = $('#' + id); el.hidden = false; btn?.setAttribute('aria-expanded', 'true');
}
function closeDrawer(id) {
  const el = $('#' + id); if (el.hidden) return;
  el.classList.add('closing');
  setTimeout(() => { el.hidden = true; el.classList.remove('closing'); }, 190);
  ({ 'key-drawer': $('#key-btn'), 'bus-drawer': $('#bus-btn') })[id]?.setAttribute('aria-expanded', 'false');
}
document.querySelectorAll('[data-close]').forEach((b) => (b.onclick = () => closeDrawer(b.dataset.close)));
$('#key-btn').onclick = () => $('#key-drawer').hidden ? (renderKey(), openDrawer('key-drawer', $('#key-btn'))) : closeDrawer('key-drawer');
function renderKey() {
  $('#key-title').textContent = `Key · ${SCENES[sceneId].title.toLowerCase().replace(/^\w/, (c) => c.toUpperCase())}`;
  const ks = places.filter((p) => p._in && p.key);
  $('#key-list').innerHTML = ks.map((p) => `<li><button class="key-item" data-id="${p.id}"><span class="key-num">${keyNumbers.get(p.id)}</span><span><strong>${esc(p.name)}</strong><small>${esc(CATS[p.category]?.label)} · ${esc(p.area)}</small></span>${iconSvg(iconFor(p.category, p.name))}</button></li>`).join('');
  $('#key-list').querySelectorAll('[data-id]').forEach((b) => (b.onclick = () => { const p = places.find((x) => x.id === b.dataset.id); if (innerWidth < 640) closeDrawer('key-drawer'); select('place', p, { fly: true }); }));
  if (unplaced) {
    $('#unplaced-note').textContent = unplaced.note;
    const rel = sceneId === 'kamand' ? unplaced.items : [];
    $('#unplaced-list').innerHTML = rel.map(([n, a]) => `<li>${esc(n)} <span style="opacity:.6">(${esc(a)})</span></li>`).join('');
    $('.unplaced').hidden = !rel.length;
  }
}

// ---------------------------------------------------------------- buses
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
let busTab = 'to-mandi', busDay = 'today', busTime = null;
const toMin = (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
const fmt = (m) => { m = ((m % 1440) + 1440) % 1440; const h = Math.floor(m / 60), mm = m % 60; return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`; };
const fmt12 = (m) => { const h = Math.floor(m / 60) % 24, mm = m % 60; return `${(h % 12) || 12}:${String(mm).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
function dayCtx() {
  if (busDay === 'today') return { d: new Date().getDay(), hol: false, today: true };
  if (busDay === 'hol') return { d: 0, hol: true, today: false };
  return { d: +busDay, hol: false, today: +busDay === new Date().getDay() };
}
function runsOn(key, { d, hol }) {
  switch (key) {
    case 'all': return true;
    case 'mon-sat': return !hol && d >= 1 && d <= 6;
    case 'mon-fri': return !hol && d >= 1 && d <= 5;
    case 'sat': return !hol && d === 6;
    case 'sun-hol': return hol || d === 0;
    case 'sat-sun-hol': return hol || d === 0 || d === 6;
  }
  return false;
}
function tripsFor(tab, dc) {
  if (!bus) return [];
  const out = [];
  if (tab === 'shuttle') {
    const every = (!dc.hol && dc.d >= 1 && dc.d <= 5) ? bus.shuttle.weekdayEvery : bus.shuttle.weekendEvery;
    for (let t = toMin(bus.shuttle.from); t <= toMin(bus.shuttle.to); t += every) out.push({ t, path: `<b>North ⇄ South</b> · from both campuses`, bus: `every ${every} min`, approx: true });
    return out;
  }
  for (const tr of bus.trips) {
    if (!runsOn(tr.days, dc)) continue;
    if (tab === 'gharpa' && tr.route === 'gharpa') {
      const t = toMin(tr.stops[0][1]);
      out.push({ t, path: `<b>${esc(tr.stops[0][0])}</b> → ${esc(tr.stops[1][0])}`, bus: tr.bus });
    } else if (tr.route === 'mandi' && tr.dir === tab) {
      const t = toMin(tr.stops[0][1]), s = toMin(tr.stops[1][1]);
      const path = tab === 'to-mandi'
        ? `<b>North</b> ${fmt(t)} → South ${fmt(s)} → Mandi ~${fmt(s + 45)}`
        : `<b>Mandi</b> ${fmt(t)} → South ${fmt(s)} → North ~${fmt(s + 10)}`;
      out.push({ t, path, bus: tr.bus, tr });
    }
  }
  return out.sort((a, b) => a.t - b.t);
}
function renderBus() {
  if (!bus) return;
  const dc = dayCtx();
  const now = new Date(), nowM = now.getHours() * 60 + now.getMinutes();
  if (busTime == null) busTime = dc.today ? nowM : 6 * 60;
  const st = $('#s-time'); st.value = busTime; paintRange(st); $('#o-time').textContent = fmt12(busTime);
  const list = tripsFor(busTab, dc).filter((x) => x.t >= busTime);
  $('#trips').innerHTML = list.length ? list.slice(0, 10).map((x, i) => {
    const inMin = dc.today ? x.t - nowM : null;
    return `<li class="trip${i === 0 ? ' first' : ''}"><span class="trip-time">${fmt(x.t)}</span><span class="trip-path">${x.path}<br><span style="opacity:.75">${esc(x.bus)}</span></span><span class="trip-in">${inMin != null && inMin >= 0 ? (inMin < 60 ? `in ${inMin} min` : `in ${Math.floor(inMin / 60)}h ${inMin % 60}m`) : ''}</span></li>`;
  }).join('') : `<li class="empty">No more ${busTab === 'shuttle' ? 'shuttles' : 'buses'} after ${fmt12(busTime)} on this day.</li>`;
  $('#bus-tabs').querySelectorAll('.seg-btn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.route === busTab)));
  $('#bus-notes').innerHTML = bus.notes.map((n) => `<li>${esc(n)}</li>`).join('') +
    `<li>Seat booking (Mandi ↔ Kamand buses): <a href="${esc(bus.booking)}" target="_blank" rel="noopener">OAS portal</a></li>` +
    bus.contacts.map(([n, p]) => `<li>${esc(n)}: <a href="tel:${esc(p)}">${esc(p)}</a></li>`).join('');
  $('#bus-source').textContent = `Source: ${bus.source}. “~” times are estimates.`;
}
function renderDayList() {
  const opts = [['today', 'Today'], ...DAYS.map((d, i) => [String(i), d]), ['hol', 'Holiday']];
  $('#day-list').innerHTML = opts.map(([v, t]) => `<li role="option" data-v="${v}" aria-selected="${v === busDay}">${t}</li>`).join('');
  $('#day-list').querySelectorAll('li').forEach((li) => (li.onclick = () => {
    busDay = li.dataset.v; $('#day-label').textContent = li.textContent; $('#day-list').hidden = true; $('#day-btn').setAttribute('aria-expanded', 'false');
    busTime = dayCtx().today ? null : 6 * 60; renderBus();
  }));
}
$('#day-btn').onclick = () => { const l = $('#day-list'); renderDayList(); l.hidden = !l.hidden; $('#day-btn').setAttribute('aria-expanded', String(!l.hidden)); };
$('#s-time').oninput = (e) => { busTime = +e.target.value; paintRange(e.target); renderBus(); };
$('#bus-tabs').querySelectorAll('.seg-btn').forEach((b) => (b.onclick = () => { busTab = b.dataset.route; renderBus(); }));
$('#bus-btn').onclick = () => { if ($('#bus-drawer').hidden) { busTime = null; renderBus(); openDrawer('bus-drawer', $('#bus-btn')); } else closeDrawer('bus-drawer'); };
function updateDockNext() {
  if (!bus) return;
  const dc = { d: new Date().getDay(), hol: false }, nowM = new Date().getHours() * 60 + new Date().getMinutes();
  const n = tripsFor('to-mandi', dc).find((x) => x.t >= nowM);
  $('#dock-next').textContent = n ? fmt(n.t) : '';
  $('#dock-next').title = n ? 'Next bus from North campus to Mandi' : '';
}
// Estimated positions of buses on the road right now (from the timetable)
let fSouth = 0.12;
function liveBuses() {
  if (!bus) return [];
  const dc = { d: new Date().getDay(), hol: false }, now = new Date(), t = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  const out = [];
  for (const tr of bus.trips) {
    if (tr.route !== 'mandi' || !runsOn(tr.days, dc)) continue;
    const a = toMin(tr.stops[0][1]), s = toMin(tr.stops[1][1]);
    if (tr.dir === 'to-mandi') {
      if (t >= a && t <= s) out.push({ id: tr.bus + a, f: lerp(0, fSouth, (t - a) / Math.max(1, s - a)), label: `${tr.bus} → Mandi` });
      else if (t > s && t <= s + 45) out.push({ id: tr.bus + a, f: lerp(fSouth, 1, (t - s) / 45), label: `${tr.bus} → Mandi` });
    } else {
      if (t >= a && t <= s) out.push({ id: tr.bus + a, f: lerp(1, fSouth, (t - a) / Math.max(1, s - a)), label: `${tr.bus} → campus` });
      else if (t > s && t <= s + 10) out.push({ id: tr.bus + a, f: lerp(fSouth, 0, (t - s) / 10), label: `${tr.bus} → North` });
    }
  }
  return out;
}

// ---------------------------------------------------------------- road trip / journey
function prepRoute() {
  if (!route || !D) return;
  route.w = route.route.map(([lon, lat]) => ll2w(lon, lat));
  route.cum = [0];
  for (let i = 1; i < route.w.length; i++) route.cum.push(route.cum[i - 1] + Math.hypot(route.w[i][0] - route.w[i - 1][0], route.w[i][1] - route.w[i - 1][1]));
  route.len = route.cum[route.cum.length - 1];
  const fOf = (x, y) => { let best = 1e18, bf = 0; for (let i = 0; i < route.w.length; i++) { const d = (route.w[i][0] - x) ** 2 + (route.w[i][1] - y) ** 2; if (d < best) { best = d; bf = route.cum[i] / route.len; } } return [bf, Math.sqrt(best)]; };
  const sg = places.find((p) => p.id === 'iit-mandi-south-campus-gate');
  if (sg) fSouth = fOf(...ll2w(...sg.lnglat))[0];
  route.stops = [];
  for (const p of places) {
    if (!['transport', 'admin', 'sight', 'services'].includes(p.category) && !p.key) continue;
    const [x, y] = ll2w(...p.lnglat); const [f, d] = fOf(x, y);
    if (d < 180) route.stops.push({ f, p });
  }
  route.stops.sort((a, b) => a.f - b.f);
  route.stops = route.stops.filter((s, i, a) => i === 0 || s.f - a[i - 1].f > 0.04);
}
function routePoint(f) {
  const d = clamp(f, 0, 1) * route.len;
  let i = route.cum.findIndex((c) => c >= d); if (i <= 0) return route.w[0];
  const t = (d - route.cum[i - 1]) / Math.max(1e-6, route.cum[i] - route.cum[i - 1]);
  return [lerp(route.w[i - 1][0], route.w[i][0], t), lerp(route.w[i - 1][1], route.w[i][1], t)];
}
function renderJourney() {
  const j = $('#journey');
  j.hidden = sceneId !== 'road';
  $('#trip-btn').classList.toggle('on', sceneId === 'road');
  if (sceneId !== 'road' || !route) return;
  $('#journey-meta').textContent = `${(route.len / 1000).toFixed(1)} km · ~50 min by bus`;
  $('#journey-stops').innerHTML = route.stops.map((s, i) => `<span class="jstop" style="left:${(s.f * 100).toFixed(1)}%" title="${esc(s.p.name)}">${i + 1}</span>`).join('');
  updateJourney();
}
function updateJourney() {
  const sj = $('#s-journey'); sj.value = journeyF * 1000; paintRange(sj);
  const km = journeyF * route.len / 1000;
  const next = route.stops.find((s) => s.f >= journeyF - 0.005);
  const [x, y] = routePoint(journeyF); const [lon, lat] = w2ll(x, y);
  const lvl = levelAt(x, y), elev = Math.round(D.base + lvl * D.interval);
  $('#journey-now').innerHTML = `<b>${km.toFixed(1)} km</b> from North campus · ~${elev} m above sea${next ? ` · next: <b>${esc(next.p.name)}</b>` : ''}`;
}
$('#s-journey').oninput = (e) => {
  journeyF = +e.target.value / 1000; paintRange(e.target); updateJourney();
  const [x, y] = routePoint(journeyF); lookAtWorld(x, y, lvZ(levelAt(x, y)));
  if (cam.zoom < cam.fit * 2.2) setZoom(cam.fit * 2.6);
  requestRender('move');
};
$('#trip-btn').onclick = () => { if (sceneId !== 'road') loadScene('road'); else { journeyF = 0; updateJourney(); fitScene(); requestRender(); } };

// ---------------------------------------------------------------- gestures
const ptrs = new Map();
let gesture = null, moved = false, pressT = 0;
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  moved = false; cancelAnimationFrame(anim);
  startGesture();
  clearTimeout(pressT);
  if (ptrs.size === 1) pressT = setTimeout(() => { if (!moved) dropPin(e.clientX, e.clientY); }, 600);
});
function startGesture() {
  const p = [...ptrs.values()];
  if (p.length === 1) gesture = { kind: 'pan', x: p[0].x, y: p[0].y, cx: cam.x, cy: cam.y };
  else if (p.length >= 2) {
    const [a, b] = p;
    gesture = { kind: 'pinch', d: Math.hypot(b.x - a.x, b.y - a.y), ang: Math.atan2(b.y - a.y, b.x - a.x), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, zoom: cam.zoom, bearing: cam.bearing, cx: cam.x, cy: cam.y, my0: (a.y + b.y) / 2, tilt: cam.tilt };
  }
}
canvas.addEventListener('pointermove', (e) => {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  const p = [...ptrs.values()];
  if (gesture?.kind === 'pan' && p.length === 1) {
    const dx = p[0].x - gesture.x, dy = p[0].y - gesture.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) { moved = true; canvas.classList.add('dragging'); }
    cam.x = gesture.cx - dx / cam.zoom; cam.y = gesture.cy - dy / cam.zoom;
    requestRender('move');
  } else if (gesture?.kind === 'pinch' && p.length >= 2) {
    moved = true;
    const [a, b] = p;
    const d = Math.hypot(b.x - a.x, b.y - a.y), ang = Math.atan2(b.y - a.y, b.x - a.x);
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    const dAng = (ang - gesture.ang) * 180 / Math.PI;
    if (Math.abs(dAng) > 6 || gesture.rotating) {
      gesture.rotating = true;
      cam.bearing = gesture.bearing; cam.x = gesture.cx; cam.y = gesture.cy;
      setView(gesture.bearing - dAng, null);
      return;
    }
    cam.x = gesture.cx; cam.y = gesture.cy; cam.zoom = gesture.zoom;
    const [px, py] = screenToPlane(gesture.mx, gesture.my);
    const [a1, b1] = zoomBounds();
    cam.zoom = clamp(gesture.zoom * d / gesture.d, a1, b1);
    cam.x = px - (mx - W / 2) / cam.zoom; cam.y = py - (my - H / 2) / cam.zoom;
    syncZoomSlider(); requestRender('move');
  }
});
function endPtr(e) {
  clearTimeout(pressT);
  ptrs.delete(e.pointerId);
  canvas.classList.remove('dragging');
  if (ptrs.size) startGesture(); else { gesture = null; requestRender('full'); }
}
canvas.addEventListener('pointerup', (e) => {
  const wasMoved = moved; endPtr(e);
  if (!wasMoved && ptrs.size === 0) {
    resultsEl.hidden || closeMenu(resultsEl);
    if (selected) deselect();
    const now = performance.now();
    if (now - (canvas._lastTap || 0) < 300) zoomAt(e.clientX, e.clientY, 1.8);
    canvas._lastTap = now;
  }
});
canvas.addEventListener('pointercancel', endPtr);
function zoomAt(sx, sy, f) { setZoom(cam.zoom * f, sx, sy); requestRender('move'); }
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (e.shiftKey) { setView(cam.bearing + e.deltaY * 0.2, null); return; }
  const f = Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0022));
  zoomAt(e.clientX, e.clientY, f);
}, { passive: false });
canvas.addEventListener('contextmenu', (e) => { e.preventDefault(); dropPin(e.clientX, e.clientY); });
window.addEventListener('keydown', (e) => {
  if (e.target.closest('input, textarea')) return;
  const k = e.key, step = 80 / cam.zoom;
  if (k === 'ArrowLeft') cam.x -= step; else if (k === 'ArrowRight') cam.x += step; else if (k === 'ArrowUp') cam.y -= step; else if (k === 'ArrowDown') cam.y += step;
  else if (k === '+' || k === '=') return zoomAnim(cam.zoom * 1.5); else if (k === '-') return zoomAnim(cam.zoom / 1.5);
  else if (k === 'q') return setView(cam.bearing - 10, null); else if (k === 'e') return setView(cam.bearing + 10, null);
  else if (k === 'Escape') { deselect(); for (const [m, b] of menus) closeMenu(m, b); closeDrawer('key-drawer'); closeDrawer('bus-drawer'); return; }
  else return;
  requestRender('move');
});
function dropPin(sx, sy) {
  const [X, Y] = screenToPlane(sx, sy);
  const [x, y] = planeToWorld(X, Y);
  const [lon, lat] = w2ll(x, y);
  const txt = `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
  const snippet = JSON.stringify({ type: 'Feature', properties: { id: 'new-place', name: 'New place', category: 'other', area: '', description: '', verified: true }, geometry: { type: 'Point', coordinates: [+lon.toFixed(5), +lat.toFixed(5)] } }, null, 1);
  navigator.clipboard?.writeText(snippet).then(() => toast(`Copied ${txt} as GeoJSON. Paste it into data/places.geojson`, 4200), () => toast(txt, 6000));
}

// ---------------------------------------------------------------- locate
$('#locate').onclick = () => {
  if (!navigator.geolocation) return toast('Location is not available here');
  $('#locate').classList.add('active'); toast('Finding you…');
  navigator.geolocation.getCurrentPosition((pos) => {
    me = { lon: pos.coords.longitude, lat: pos.coords.latitude };
    const [x, y] = ll2w(me.lon, me.lat);
    if (inSlab(x, y)) { flyTo(x, y, lvZ(levelAt(x, y)), Math.max(cam.zoom, cam.fit * 3)); toast('You are here'); }
    else {
      const other = Object.keys(SCENES).find((id) => id !== sceneId && sceneBoxes[id] && sceneBoxes[id](me.lon, me.lat));
      toast(other ? `You're near ${SCENES[other].title.toLowerCase()} — switching` : 'You are outside this map', 3000);
      if (other) loadScene(other);
    }
    requestRender('full');
  }, () => { $('#locate').classList.remove('active'); toast('Couldn’t get your location'); }, { enableHighAccuracy: true, timeout: 15000 });
};
const sceneBoxes = {};

// ---------------------------------------------------------------- scenes
const cache = {};
async function getJSON(u) { const r = await fetch(u, { cache: 'no-cache' }); if (!r.ok) throw new Error(u); return r.json(); }
async function loadScene(id, { placeId } = {}) {
  if (!SCENES[id]) id = 'kamand';
  const s = SCENES[id];
  canvas.classList.add('swap');
  $('#scene-title').classList.add('swap');
  const data = cache[id] || (cache[id] = await getJSON(`data/scenes/${id}.json`));
  await new Promise((r) => setTimeout(r, sceneId ? 220 : 0));
  sceneId = id; D = data; selected = null; pop.hidden = true;
  for (const n of pinNodes.values()) n.remove(); pinNodes.clear();
  $('#scene-title').textContent = s.title; $('#scene-kicker').textContent = s.kicker; $('#scene-sub').textContent = s.sub;
  document.title = `${s.title[0] + s.title.slice(1).toLowerCase()} · Kamand Map`;
  cam.bearing = sceneBearing(s); cam.tilt = s.tilt / 100; cam.hills = 1; cam.bld = id === 'road' ? 2.5 : 1.8;
  // place membership
  for (const p of places) { const [x, y] = ll2w(...p.lnglat); p._x = x; p._y = y; p._l = levelAt(x, y); p._in = inSlab(x, y); }
  for (const q of pois) { const [x, y] = ll2w(q.x, q.y); q._x = x; q._y = y; q._l = levelAt(x, y); q._in = inSlab(x, y) && !(id === 'road' && (q._scene === 'mandi' || q._scene === 'kamand')); }
  keyNumbers = new Map(); places.filter((p) => p._in && p.key).forEach((p, i) => keyNumbers.set(p.id, i + 1));
  makeTrees();
  if (id === 'road') prepRoute();
  buildCache(); fitScene(); syncViewSliders();
  history.replaceState(null, '', `#${id}${placeId ? '/' + placeId : ''}`);
  render(); lastFullMs = 0;
  requestAnimationFrame(() => { canvas.classList.remove('swap'); $('#scene-title').classList.remove('swap'); });
  renderJourney();
  if (!$('#key-drawer').hidden) renderKey();
  if (placeId) { const p = places.find((x) => x.id === placeId); if (p && p._in) select('place', p, { fly: true }); }
}
function makeTrees() {
  // Decorative tree clumps on open hillsides (seeded, so they don't jump around)
  trees = [];
  const r = rng(hash(sceneId));
  const occ = new Set();
  const cell = 14;
  const mark = (x, y) => occ.add(Math.round(x / cell) + ',' + Math.round(y / cell));
  for (const b of D.bld) for (let i = 0; i < b.r.length; i += 2) mark(b.r[i], b.r[i + 1]);
  for (const rd of D.roads) for (let i = 0; i < rd.p.length; i += 3) mark(rd.p[i], rd.p[i + 1]);
  for (const w of D.water) if (w.rings && w.rings.length) { const r = typeof w.rings[0] === 'number' ? w.rings : w.rings[0]; for (let i = 0; i < r.length; i += 2) mark(r[i], r[i + 1]); }
  const wr = D.water.filter((w) => w.rings && w.rings.length).map((w) => (typeof w.rings[0] === 'number' ? w.rings : w.rings[0]));
  const inRing = (q, x, y) => { let c = false; for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) { const yi = q[i + 1], yj = q[j + 1]; if ((yi > y) !== (yj > y) && x < ((q[j] - q[i]) * (y - yi)) / (yj - yi) + q[i]) c = !c; } return c; };
  const wet = (x, y) => wr.some((q) => inRing(q, x, y));
  const near = (x, y) => { if (wet(x, y)) return true; const cx = Math.round(x / cell), cy = Math.round(y / cell); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (occ.has((cx + i) + ',' + (cy + j))) return true; return false; };
  let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
  for (const p of D.slab) { const q = p[0]; for (let i = 0; i < q.length; i += 2) { minX = Math.min(minX, q[i]); maxX = Math.max(maxX, q[i]); minY = Math.min(minY, q[i + 1]); maxY = Math.max(maxY, q[i + 1]); } }
  const target = sceneId === 'road' ? 1400 : 1100;
  const size = sceneId === 'road' ? 22 : 9;
  for (let k = 0; k < target * 6 && trees.length < target; k++) {
    // clumps: pick a centre, then a few trees around it
    const cx = lerp(minX, maxX, r()), cy = lerp(minY, maxY, r());
    if (!inSlab(cx, cy) || near(cx, cy)) continue;
    const n = 2 + Math.floor(r() * 5);
    for (let t = 0; t < n; t++) {
      const x = cx + (r() - .5) * size * 5, y = cy + (r() - .5) * size * 5;
      if (!inSlab(x, y) || near(x, y)) continue;
      trees.push({ x, y, l: levelAt(x, y), s: size * (0.75 + r() * 0.6), c: PAL.tree[Math.floor(r() * PAL.tree.length)] });
    }
  }
}

// ---------------------------------------------------------------- boot
function resize() {
  W = innerWidth; H = innerHeight; DPR = Math.min(2, devicePixelRatio || 1);
  canvas.width = W * DPR; canvas.height = H * DPR;
  if (D) { const z = cam.zoom / cam.fit; fitScene(); cam.zoom = cam.fit * z; syncZoomSlider(); full(); }
}
window.addEventListener('resize', resize);
window.addEventListener('hashchange', () => {
  const [sid, pid] = location.hash.slice(1).split('/');
  if (sid && sid !== sceneId) loadScene(sid, { placeId: pid });
  else if (pid && (!selected || selected.it.id !== pid)) { const p = places.find((x) => x.id === pid); if (p && p._in) select('place', p, { fly: true }); }
});

(async function boot() {
  resize();
  const [pl, po, up, bs, rt] = await Promise.all([
    getJSON('data/places.geojson'), getJSON('data/poi.json'), getJSON('data/unplaced.json').catch(() => null), getJSON('data/bus.json').catch(() => null), getJSON('data/scenes/route.json').catch(() => null)]);
  places = pl.features.map((f) => ({ ...f.properties, lnglat: f.geometry.coordinates, _s: norm([f.properties.name, ...(f.properties.aliases || []), f.properties.area, f.properties.description].join(' ')) }));
  pois = po.p.map(([n, c, x, y], i) => ({ i, n, c, x, y, _s: norm(n + ' ' + (CATS[c]?.label || '')) }));
  unplaced = up; bus = bs; route = rt;
  // which scene each place belongs to (rough boxes, refined per scene by the island outline)
  const boxes = { kamand: [76.972, 31.762, 77.008, 31.790], mandi: [76.915, 31.692, 76.958, 31.724] };
  for (const [id, b] of Object.entries(boxes)) sceneBoxes[id] = (lon, lat) => lon > b[0] && lon < b[2] && lat > b[1] && lat < b[3];
  sceneBoxes.road = (lon, lat) => lon > 76.925 && lon < 77.006 && lat > 31.698 && lat < 31.788;
  for (const p of places) p._scene = Object.keys(boxes).find((id) => sceneBoxes[id](...p.lnglat)) || null;
  for (const q of pois) q._scene = Object.keys(boxes).find((id) => sceneBoxes[id](q.x, q.y)) || (sceneBoxes.road(q.x, q.y) ? 'road' : null);
  updateDockNext(); setInterval(() => { updateDockNext(); if (sceneId === 'road') updatePins(); }, 30000);
  const [sid, pid] = location.hash.slice(1).split('/');
  await loadScene(sid || 'kamand', { placeId: pid });
  $('#loading').classList.add('done');
  setTimeout(() => $('#loading').remove(), 600);
  if (new URLSearchParams(location.search).has('buses')) $('#bus-btn').click();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})().catch((e) => { console.error(e); $('#loading span').textContent = 'Couldn’t load the map. Check your connection.'; });

window.kamand = { cam, get D() { return D; }, loadScene, select, places };
