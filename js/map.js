// The boundary map. It is drawn on the phone, so it needs no internet.
import * as core from './core.js';
import { h } from './ui.js';

const DARK = '#12382a', AMBER = '#ffc83d', COLORS = { INSIDE: '#1769e0', EDGE: '#b36b00', OUTSIDE: '#d02b1b' };
export const whereClass = where => ({ INSIDE: 'good', EDGE: 'warn', OUTSIDE: 'bad' })[where] || '';

/** A boundary ready for drawing, in metres from its middle. Null when the text is damaged. */
export function ground(text) {
  const g = core.openBoundary(text);
  // One path for each shape: together, zones that overlap would cancel each other out.
  return g && { ...g, paths: g.shapes.map(s => { const p = new Path2D(); for (const r of s) { r.forEach(([x, y], i) => i ? p.lineTo(x, y) : p.moveTo(x, y)); p.closePath(); } return p; }) };
}

/** The view is its middle in metres and the pixels for one metre. [me] is included when it is not hopelessly far away. */
export function wholeArea(g, me, w, h, margin) {
  let [l, t, r, b] = [-g.halfW, -g.halfH, g.halfW, g.halfH];
  if (me) { const [x, y] = g.at(me.lat, me.lon); if (Math.max(Math.abs(x), Math.abs(y)) < 12 * Math.max(g.halfW, g.halfH)) [l, t, r, b] = [Math.min(l, x), Math.min(t, y), Math.max(r, x), Math.max(b, y)]; }
  return { x: (l + r) / 2, y: (t + b) / 2, scale: Math.min((w - 2 * margin) / Math.max(1, r - l), (h - 2 * margin) / Math.max(1, b - t)) };
}

/** Draws on [c] at its size on the page. */
export function draw(c, g, view, me, where, photos = [], unit = 1) {
  const dpr = Math.min(devicePixelRatio, 3), w = c.clientWidth, high = c.clientHeight, x = c.getContext('2d');
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(high * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(high * dpr); }
  x.setTransform(dpr, 0, 0, dpr, 0, 0);
  x.fillStyle = '#dde3dc'; x.fillRect(0, 0, w, high);
  x.save();
  x.translate(w / 2, high / 2); x.scale(view.scale, view.scale); x.translate(-view.x, -view.y);
  x.fillStyle = '#b9d6b0'; x.lineJoin = 'round';
  for (const p of g.paths) x.fill(p, 'evenodd');
  for (const [color, width] of [[DARK, 4.5], [AMBER, 2.5]]) { x.strokeStyle = color; x.lineWidth = width * unit / view.scale; for (const p of g.paths) x.stroke(p); }
  x.restore();
  const spot = p => { const [a, b] = g.at(p.lat, p.lon); return [(a - view.x) * view.scale + w / 2, (b - view.y) * view.scale + high / 2]; };
  const dot = (at, r, color) => { x.beginPath(); x.arc(at[0], at[1], r, 0, 7); x.fillStyle = color; x.fill(); };
  for (const p of photos) { const at = spot(p); dot(at, 5.5 * unit, DARK); dot(at, 3.5 * unit, '#fff'); }
  if (!me) return;
  const at = spot(me), color = COLORS[where] || DARK, around = (me.accuracy || 0) * view.scale;
  if (around > 8 * unit) { dot(at, around, color + '2e'); x.strokeStyle = color; x.lineWidth = unit; x.stroke(); }
  dot(at, 9 * unit, '#fff'); dot(at, 6.5 * unit, color);
}

/** Room is left for the buttons below. */
const fit = (g, me, w, high) => { const v = wholeArea(g, me, w, high - 40, 30); return { ...v, y: v.y + 20 / v.scale }; };

/** The big map: drag, pinch, and two buttons. [now] gives the present position and check. Returns the element and a function that draws it again. */
export function bigMap(name, g, now, photos) {
  const c = h('canvas', { 'aria-label': 'Map of ' + name, role: 'img' }), length = h('span'), bar = h('i');
  let moved = null, view = null;
  const paint = () => {
    const w = c.clientWidth, high = c.clientHeight, { me, where } = now();
    if (!w || !high) return;
    // Follows the position until the user moves the map.
    view = moved || fit(g, me, w, high);
    draw(c, g, view, me, where, photos);
    let round = 1;
    for (let e = 1; e < 1e7; e *= 10) for (const n of [1, 2, 5]) if (e * n * view.scale <= w * 0.3) round = e * n;
    length.textContent = core.distance(round).replace('.0', ''); bar.style.width = round * view.scale + 'px';
    mine.hidden = !me;
  };
  const mine = h('button', { onclick: () => { const { me } = now(), [x, y] = g.at(me.lat, me.lon); moved = { x, y, scale: Math.max(view.scale, Math.min(c.clientWidth, c.clientHeight) / 1000) }; paint(); } }, 'My position');
  const fingers = new Map();
  const middle = () => { const l = [...fingers.values()], n = l.length; return { x: l.reduce((a, p) => a + p[0], 0) / n, y: l.reduce((a, p) => a + p[1], 0) / n, far: n > 1 ? Math.hypot(l[0][0] - l[1][0], l[0][1] - l[1][1]) : 0 }; };
  const place = e => { const r = c.getBoundingClientRect(); return [e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2]; };
  c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); fingers.set(e.pointerId, place(e)); });
  c.addEventListener('pointermove', e => {
    if (!fingers.has(e.pointerId) || !view) return;
    const a = middle(); fingers.set(e.pointerId, place(e)); const b = middle();
    const whole = fit(g, now().me, c.clientWidth, c.clientHeight).scale;
    const scale = Math.min(Math.max(whole, 4), Math.max(whole / 4, view.scale * (a.far && b.far ? b.far / a.far : 1)));
    // The ground under the fingers stays under the fingers.
    moved = { x: view.x + a.x / view.scale - b.x / scale, y: view.y + a.y / view.scale - b.y / scale, scale };
    paint();
  });
  for (const t of ['pointerup', 'pointercancel']) c.addEventListener(t, e => fingers.delete(e.pointerId));
  return [h('div.map', null, c, h('b', null, 'N', h('br'), '▲'), h('div.scale', null, length, bar), h('div.keys2', null, mine, h('button', { onclick: () => { moved = null; paint(); } }, 'Whole area'))), paint];
}

/** The text of a map file. A KMZ is a ZIP file with the KML inside. */
export async function mapText(file) {
  if (file.size > 24e6) throw new Error('it is too large');
  const bytes = new Uint8Array(await file.arrayBuffer()), v = new DataView(bytes.buffer), utf8 = new TextDecoder();
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) return utf8.decode(bytes);
  // The list of contents is at the end of a ZIP file.
  let end = bytes.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('it is damaged');
  for (let n = v.getUint16(end + 10, true), i = v.getUint32(end + 16, true); n > 0 && i + 46 <= bytes.length; n--) {
    const nameLong = v.getUint16(i + 28, true), name = utf8.decode(bytes.subarray(i + 46, i + 46 + nameLong));
    if (name.toLowerCase().endsWith('.kml')) {
      const at = v.getUint32(i + 42, true), start = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), data = bytes.subarray(start, start + v.getUint32(i + 20, true));
      if (v.getUint32(i + 24, true) > 60e6) throw new Error('it is too large');
      if (v.getUint16(i + 10, true) === 0) return utf8.decode(data);
      if (typeof DecompressionStream === 'undefined') throw new Error('this phone cannot open KMZ. Use the KML file instead');
      return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    }
    i += 46 + nameLong + v.getUint16(i + 30, true) + v.getUint16(i + 32, true);
  }
  throw new Error('it has no KML map inside');
}
