import * as core from './core.js';
import * as store from './store.js';
import * as map from './map.js';
import { state } from './store.js';
import { drawStamp, loadFonts } from './stamp.js';
import * as photo from './photo.js';
import { gps, pose, ageOf, heading, isApple, needsMotionPermission, refreshGps, startGps, startMotion } from './sensors.js';
import { h, icon, small, section, nav, main, second, link, toggle, slider, choice, pick, chips, field, place, color, ask, toast, chooseFile } from './ui.js';

const app = document.getElementById('app');
const settings = () => store.settings;
const onOff = b => b ? 'On' : 'Off';
const title = s => s[0] + s.slice(1).toLowerCase().replaceAll('_', ' ');
const initials = name => { const w = name.split(' ').filter(Boolean); return [w[0], w.length > 1 && w.at(-1)].filter(Boolean).map(x => x[0].toUpperCase()).join(''); };
const filled = list => list.filter(s => s && s.trim());
const fail = what => e => { console.error(e); toast(`${what}: ${e.message || 'unknown error'}`); };
const pad = (n, l = 2) => String(n).padStart(l, '0');
const canShareFiles = f => !!navigator.canShare?.({ files: [f] });
const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

let logos = [], signature = null; // Pictures for the stamp
let unlocked = null; // The user whose PIN was entered since the app opened
let motion = false, busy = false;

// The chosen area's boundary, ready for drawing, or null.
let ground = null, checked = [];
async function loadGround() {
  const a = store.area(), text = a?.boundary ? await store.boundaryText(a.id) : '', g = text && map.ground(text) || null;
  if (store.area()?.id !== a?.id) return;
  ground = g;
  // Photos taken before the boundary was ready still get their check.
  if (g) await store.checkPhotos(a.name, g.check, false);
}
/** The camera asks many times a second, but the answer changes only with the position. */
function areaCheck(fix) {
  if (!ground || !fix) return null;
  if (checked[0] !== fix || checked[1] !== ground) checked = [fix, ground, ground.check(fix.lat, fix.lon, fix.accuracy ?? null)];
  return checked[2];
}
async function keepBoundary(a, text) {
  await store.setBoundary(a.id, text);
  if (text) await store.checkPhotos(a.name, map.ground(text).check, true);
  await loadGround();
}
const addBoundary = (a, then) => chooseFile(null, async f => {
  try {
    const r = core.importBoundary(await map.mapText(f), a.name);
    if (r.problem) throw new Error(r.problem);
    await keepBoundary(a, r.text);
    then();
    toast(r.summary);
  } catch (e) { fail('The boundary could not be used')(e); }
});
const boundaryHelp = () => small('Add a KML, KMZ or GeoJSON file of the boundary, for example from your GIS staff. If the file has many protected areas, the one with the same name is used. The map then works without internet.');
function mapOptions(a) {
  const d = ask('Map options', [
    toggle('Show on camera', settings().camera.map, on => { settings().camera.map = on; store.saveSettings().catch(fail('Not saved')); }, 'The small map in the corner'),
    second('Change boundary file', () => { d.remove(); addBoundary(a, again); }),
    link('Remove boundary', () => { d.remove(); removeBoundary(a); }, 'start bad'),
  ], ['Done']);
}
const removeBoundary = a => ask('Remove the boundary?', `The map of ${a.name} will be removed from the app. Photos stay, with the area check they already have. You can add a file again later.`, ['Cancel'],
  ['Remove', () => keepBoundary(a, '').then(again, fail('The boundary could not be removed')), 'bad']);
// Only the place is handed over, not the photo or its number. The app itself never goes online for it.
const mapsButton = (lat, lon) => [h('a.button.second', { href: `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(7)}%2C${lon.toFixed(7)}`, target: '_blank', rel: 'noopener noreferrer', role: 'button' }, 'Open in Google Maps'), small('Needs internet. Google will receive this location.')];

let loads = 0;
async function loadStampImages() {
  const turn = ++loads, list = await Promise.all((await store.logos()).map(photo.decode));
  const s = state.userId && await store.getFile('signature' + state.userId), ink = s ? await photo.decode(s) : null;
  if (turn === loads) [logos, signature] = [list, ink]; // A slower, earlier load must not replace a later one.
}
const pickArea = (id, then) => { state.areaId = id; ground = null; Promise.all([store.save(), loadStampImages(), loadGround()]).then(then, fail('Not saved')); };

// What is known right now

function localTime(d) {
  return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(), hour: d.getHours(), minute: d.getMinutes(), second: d.getSeconds(), offsetMinutes: -d.getTimezoneOffset() };
}
function iso(d) {
  const o = -d.getTimezoneOffset(), a = Math.abs(o);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${o < 0 ? '-' : '+'}${pad(a / 60 | 0)}:${pad(a % 60)}`;
}
const quality = () => core.quality(gps.fix?.accuracy ?? null, ageOf(gps.fix), settings().warnAboveM);

function currentShot(withHeading = true) {
  const now = new Date(), user = store.user(), area = store.area();
  const fix = quality() === 'NONE' ? null : gps.fix;
  return {
    takenAt: iso(now), time: localTime(now), millis: now.getMilliseconds(), fix, fixAgeS: ageOf(fix),
    heading: withHeading ? heading(cam.front, fix, settings().stamp.compass.trueNorth) : null,
    area: area?.name || '', user: user?.name || '', userTitle: user?.title || '', site: state.site, category: state.category, note: state.note, number: store.numberOf(area), areaCheck: areaCheck(fix),
  };
}
/** Fixed example values, with the person's own names where they have typed them. */
function sampleData() {
  const s = currentShot();
  return {
    ...s, time: { year: 2026, month: 12, day: 28, hour: 8, minute: 5, second: 9, offsetMinutes: 480 }, fix: { lat: 14.5995, lon: 120.9842, accuracy: 4, altitude: 45, msl: true }, fixAgeS: 0,
    heading: { degrees: 133, isTrue: true }, area: s.area || 'Your protected area', user: s.user || 'Your name', site: s.site || 'Station 3', category: s.category || 'Wildlife', note: s.note || 'Your note', number: s.number || 'PA-0001',
  };
}

// Pages. The phone's own back gesture works because every page is a step in the browser history.

const stack = [];
let leave = [];
function go(name, params = {}) { toast(''); stack.push({ name, params }); history.pushState(stack.length, ''); show(); }
const back = () => history.back();
addEventListener('popstate', () => { document.querySelectorAll('dialog').forEach(d => d.remove()); if (stack.length) { stack.pop(); show(); } });

function show() {
  leave.forEach(f => f()); leave = [];
  app.querySelectorAll('.page').forEach(p => p.remove());
  const top = stack.at(-1);
  cam.box?.toggleAttribute('inert', !!top);
  // A covered camera is not drawn, which saves battery.
  if (cam.box) cam.box.style.visibility = top ? 'hidden' : '';
  if (top) app.append(pages[top.name](top.params)); else tick();
}
/** Draws the page again in place, for changes that add or remove controls. */
function again() {
  const y = app.querySelector('.page .body')?.scrollTop;
  show();
  const b = app.querySelector('.page .body');
  if (b) b.scrollTop = y;
}
const urls = blob => { const u = URL.createObjectURL(blob); leave.push(() => URL.revokeObjectURL(u)); return u; };

const page = (name, onBack, content, { top, action, foot } = {}) => h('section.page', null,
  h('div.bar', null, onBack && h('button.back', { onclick: onBack, 'aria-label': 'Back' }, icon('back')), h('h1', null, name), action), top, h('div.body', null, content), foot && h('div.foot', null, foot));

function setTheme() {
  const t = settings().theme;
  const light = t === 'LIGHT' || t === 'SYSTEM' && matchMedia('(prefers-color-scheme: light)').matches;
  document.documentElement.classList.toggle('light', light);
}

// Camera

const cam = { box: null, video: null, stream: null, front: false, zoom: 1, countdown: 0, timer: null, torch: false, canZoom: null, problem: '' };
const wide = () => ['R16_9', 'FULL'].includes(settings().camera.ratio);
const ratioOf = () => ({ SQUARE: 1, R4_3: 4 / 3, R16_9: 16 / 9, FULL: Math.max(innerWidth, innerHeight) / Math.min(innerWidth, innerHeight) })[settings().camera.ratio];
/** Width over height, so the saved photo is exactly what the preview shows. */
const frameShape = () => innerWidth > innerHeight ? ratioOf() : 1 / ratioOf();
const RATIOS = [['SQUARE', '1:1'], ['R4_3', '4:3'], ['R16_9', '16:9'], ['FULL', 'Full']];

let starting = 0;
async function startCamera() {
  const mine = ++starting;
  stopCamera();
  if (!navigator.mediaDevices?.getUserMedia) { cam.problem = 'This browser cannot use the camera.'; tick(); return; }
  try {
    const size = wide() ? { width: { ideal: 3840 }, height: { ideal: 2160 } } : { width: { ideal: 4032 }, height: { ideal: 3024 } };
    const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: cam.front ? 'user' : 'environment', ...size } });
    if (mine !== starting) { stream.getTracks().forEach(t => t.stop()); return; }
    cam.stream = stream;
    const track = stream.getVideoTracks()[0], can = track.getCapabilities?.() || {};
    cam.torch = !!can.torch;
    cam.canZoom = can.zoom?.max > 1 ? can.zoom : null;
    cam.zoom = 1;
    cam.problem = '';
    track.addEventListener('ended', () => { if (cam.stream === stream && !document.hidden) startCamera(); });
    cam.video.srcObject = stream;
    await cam.video.play().catch(() => {});
    setZoom(1);
  } catch (e) {
    if (mine !== starting) return;
    cam.problem = e.name === 'NotAllowedError' ? 'The camera is not allowed. ' + (isApple ? 'Open Settings, Apps, Safari, Camera and choose Allow. Then open PA GeoLens again.' : 'Allow the camera for this site and try again.')
      : 'The camera could not start. Close other camera apps and try again.';
  }
  tick();
}
function stopCamera() { cam.stream?.getTracks().forEach(t => t.stop()); cam.stream = null; if (cam.video) cam.video.srcObject = null; }

function setZoom(z) {
  cam.zoom = Math.min(cam.canZoom?.max ?? 4, 8, Math.max(1, z));
  // Where the browser cannot move the real zoom, the picture is enlarged instead.
  if (cam.canZoom) cam.stream?.getVideoTracks()[0].applyConstraints({ advanced: [{ zoom: cam.zoom }] }).catch(() => { cam.canZoom = null; });
  const digital = cam.canZoom ? 1 : cam.zoom;
  cam.video.style.transform = `scale(${cam.front ? -digital : digital}, ${digital})`;
  const stops = [...cam.parts.stops.children], at = [1, 2, 4], near = at.reduce((a, b) => Math.abs(b - cam.zoom) < Math.abs(a - cam.zoom) ? b : a);
  stops.forEach((b, i) => { const on = at[i] === near; b.className = on ? 'on' : ''; b.textContent = (on ? cam.zoom.toFixed(Math.abs(cam.zoom - Math.round(cam.zoom)) < 0.05 ? 0 : 1) : at[i]) + '×'; });
}

function buildCamera() {
  const editCamera = change => { Object.assign(settings().camera, change); store.saveSettings().catch(fail('Not saved')); tick(); };
  const tool = (name, pic, onclick) => h('button', { onclick }, pic, h('span', null, name));
  const c = cam.parts = {
    status: h('b'), where: h('div'), allow: link('Allow', () => { startGps(); toast(isApple ? 'If nothing is asked, open Settings, Privacy & Security, Location Services, Safari Websites.' : ''); }, ''),
    flash: tool('Flash', icon('flash'), () => { editCamera({ flash: settings().camera.flash === 'ON' ? 'OFF' : 'ON' }); }),
    ratio: tool('Ratio', h('b'), () => { c.ratios.hidden = !c.ratios.hidden; }),
    timer: tool('Timer', icon('timer'), () => editCamera({ timerSeconds: { 0: 3, 3: 10 }[settings().camera.timerSeconds] ?? 0 })),
    grid: tool('Grid', icon('grid'), () => editCamera({ grid: !settings().camera.grid })),
    phone: tool(isApple ? 'iPhone' : 'Phone', icon('phone'), () => press(true)),
    settings: tool('Settings', icon('settings'), () => go('settings')),
    ratios: h('div.ratios', { hidden: true }),
    overlay: h('canvas', { 'aria-hidden': 'true' }), lines: h('div.lines'), level: h('div.level'), count: h('div.count', { role: 'timer' }), problem: h('div.problem'),
    pencil: h('button.pencil', { onclick: () => go(store.area() && !store.user() ? 'users' : 'details') }), small: h('div.smallmap', { hidden: true }, h('button', { onclick: () => go('map') }, h('canvas'), h('span')),
      h('button.hide', { 'aria-label': 'Hide the map', onclick: () => { editCamera({ map: false }); toast('Map hidden. Show it again in Settings > Photo.'); } }, '×')), strip: h('div.strip', { 'aria-hidden': 'true', onclick: () => go('details') }),
    last: h('button.last', { onclick: () => go('photos') }), shutter: h('button.shutter', { onclick: () => press(false) }),
  };
  cam.video = h('video', { playsinline: true, muted: true, autoplay: true });
  cam.video.muted = true;
  c.frame = h('div.frame', null, cam.video, c.lines, c.level, c.overlay, c.strip, c.small);
  c.view = h('div.view', null, c.frame, c.count, c.problem);
  c.stops = h('div.stops', null, [1, 2, 4].map(z => h('button', { 'aria-label': 'Zoom ' + z, onclick: () => setZoom(z) }, z + '×')));
  c.top = h('div.top', null, h('div.gps', null, h('div', { role: 'status' }, c.status, c.where), c.allow), h('div.tools', null, c.flash, c.ratio, c.timer, c.grid, c.phone, c.settings));
  // The stamp already shows the area and the name. Tapping it, or the pencil, opens the page where both are changed.
  c.bottom = h('div.bottom', null, h('div.who', null, c.stops, c.pencil),
    h('div.keys', null, c.last, c.shutter, h('button.flip', { 'aria-label': 'Switch camera', onclick: () => { cam.front = !cam.front; startCamera(); } }, icon('flip'))));
  cam.box = h('section.camera', null, c.view, c.top, c.ratios, c.bottom);
  app.replaceChildren(cam.box);

  // Pinch to zoom
  const fingers = new Map();
  let start = null;
  c.view.addEventListener('pointerdown', e => { fingers.set(e.pointerId, e); if (fingers.size === 2) start = [spread(), cam.zoom]; });
  c.view.addEventListener('pointermove', e => { if (!fingers.has(e.pointerId)) return; fingers.set(e.pointerId, e); if (fingers.size === 2 && start) setZoom(start[1] * spread() / start[0]); });
  for (const t of ['pointerup', 'pointercancel', 'pointerleave']) c.view.addEventListener(t, e => { fingers.delete(e.pointerId); start = null; });
  const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1; };

  cam.pickRatio = () => c.ratios.replaceChildren(choice(null, RATIOS, settings().camera.ratio, r => { const was = wide(); c.ratios.hidden = true; editCamera({ ratio: r }); if (was !== wide()) startCamera(); }));
  new ResizeObserver(tick).observe(c.view);
  showLast();
}

const set = (e, text) => { if (e.textContent !== text) e.textContent = text; };
const label = (button, value, name) => { set(button.querySelector('span'), value); button.setAttribute('aria-label', `${name}, ${value}`); };

let drawn = '', mapped = [];
/** Brings the camera screen up to date. Runs a few times a second, and only touches what changed. */
function tick() {
  if (!cam.box || document.hidden) return;
  refreshGps();
  if (stack.length) return;
  const c = cam.parts, s = settings(), q = quality(), fix = q === 'NONE' ? null : gps.fix, age = ageOf(gps.fix);
  const near = fix?.accuracy != null ? `±${Math.round(fix.accuracy)} m` : 'accuracy unknown';
  const [cls, status] = gps.error === 'denied' ? ['bad', 'Location is not allowed'] : gps.error && !fix ? ['bad', 'Location is turned off or unavailable'] : q === 'NONE' ? ['bad', 'Searching for GPS']
    : q === 'OLD' ? ['warn', `Location is ${core.ageText(age)} old`] : q === 'WEAK' ? ['warn', fix.accuracy >= 1000 ? 'Precise Location is off' : `Weak GPS, ${near}`] : ['good', `GPS ready, ${near}`];
  c.status.className = cls;
  set(c.status, status);
  c.where.hidden = !!fix; // The stamp already shows the coordinates.
  if (!fix) set(c.where, gps.error ? 'Photos will have no coordinates' : 'Stay under open sky');
  c.allow.hidden = !(gps.error && !fix);
  c.flash.disabled = !cam.torch;
  label(c.flash, !cam.torch ? 'None' : s.camera.flash === 'ON' ? 'On' : 'Off', 'Flash');
  set(c.ratio.querySelector('b'), RATIOS.find(r => r[0] === s.camera.ratio)[1]);
  c.ratio.setAttribute('aria-label', 'Ratio, ' + RATIOS.find(r => r[0] === s.camera.ratio)[1]);
  if (c.ratios.hidden || !c.ratios.firstChild) cam.pickRatio();
  label(c.timer, s.camera.timerSeconds ? s.camera.timerSeconds + ' s' : 'Off', 'Timer');
  label(c.grid, onOff(s.camera.grid), 'Grid');
  const missing = !store.area() ? 'Set area' : !store.user() ? 'Set user' : '';
  if (c.pencil.title !== (missing || 'Photo details and user')) {
    c.pencil.title = missing || 'Photo details and user';
    c.pencil.setAttribute('aria-label', c.pencil.title);
    c.pencil.replaceChildren(missing || icon('details'));
  }
  c.shutter.disabled = busy;
  c.shutter.setAttribute('aria-label', cam.countdown ? 'Stop timer' : 'Take photo');
  set(c.count, cam.countdown ? '' + cam.countdown : '');
  c.lines.hidden = !s.camera.grid;
  c.level.hidden = !(s.camera.level && motion);
  const off = Math.abs(((pose.roll + 45) % 90 + 90) % 90 - 45);
  c.level.className = 'level' + (off < 1 ? ' ok' : '');
  c.level.style.transform = `rotate(${pose.roll}deg)`;
  c.problem.replaceChildren(...(cam.problem ? [cam.problem, second('Try again', startCamera)] : []));
  c.problem.hidden = !cam.problem;

  // Upright, the picture is as wide as the screen. It sits between the bars when it fits. A taller one starts just below the GPS line,
  // or at the very top when the screen is too short, so its edge never cuts through the icons.
  const [vw, vh] = [c.view.clientWidth, c.view.clientHeight];
  if (!vw || !vh) return;
  const shape = frameShape(), across = getComputedStyle(c.top).display === 'contents';
  const topBar = across ? 0 : c.top.offsetHeight, bottomBar = across ? 0 : c.bottom.offsetHeight;
  const tall = Math.min(vw / shape, vh), w = Math.round(tall * shape), whole = Math.round(tall), room = vh - topBar - bottomBar;
  const line = across ? 0 : c.top.firstChild.offsetTop + c.top.firstChild.offsetHeight;
  const y = Math.round(tall <= room ? topBar + (room - tall) / 2 : vh - tall >= line ? line : 0);
  // The stamp is shown clear of the buttons. In the photo itself it goes to the real edges.
  const from = Math.max(y, topBar) - y, hh = Math.min(y + whole, vh - bottomBar) - y - from, dpr = Math.min(devicePixelRatio, 3);
  Object.assign(c.frame.style, { width: w + 'px', height: whole + 'px', top: y + 'px', left: (vw - w) / 2 + 'px' });
  Object.assign(c.overlay.style, { top: from + 'px', height: hh + 'px' });
  // A picture that would end in the middle of the buttons stops above them instead. The photo keeps that last part.
  const under = y + whole - (vh - bottomBar);
  c.frame.style.setProperty('--under', !across && under > 1 && y + whole < vh - 1 ? under + 'px' : '0px');
  c.ratios.style.top = across ? '' : topBar - 4 + 'px';
  const shot = currentShot();
  const turn = pose.turn;
  c.small.hidden = !(ground && s.camera.map);
  if (!c.small.hidden) {
    const now = JSON.stringify([w, hh, turn, state.settings, state.areaId, fix && [fix.lat, fix.lon, fix.accuracy]]);
    if (now !== mapped[0] || ground !== mapped[1]) {
      mapped = [now, ground];
      const where = shot.areaCheck?.where, corner = core.freeCornerFor(state.settings, turn), words = where ? core.areaLabel(where) : 'No GPS yet', button = c.small.firstChild, picture = button.firstChild;
      const lower = corner === 2 || corner === 3;
      Object.assign(c.small.style, { left: corner === 0 || corner === 3 ? '10px' : '', right: corner === 0 || corner === 3 ? '' : '10px', top: from + (corner < 0 ? (hh - 108) / 2 : lower ? hh - 118 : 10) + 'px' });
      button.setAttribute('aria-label', 'Map, ' + words);
      button.lastChild.className = map.whereClass(where); set(button.lastChild, words);
      map.draw(picture, ground, map.wholeArea(ground, fix, picture.clientWidth, picture.clientHeight, 12), fix, where, [], 0.75);
    }
  }
  // Seconds matter only when the stamp shows them; the compass moves in whole degrees.
  const key = JSON.stringify([w, hh, turn, state.settings, { ...shot, takenAt: 0, millis: 0, heading: shot.heading && [Math.round(shot.heading.degrees), shot.heading.isTrue], fix: fix && [fix.lat, fix.lon, fix.accuracy, fix.altitude], fixAgeS: age > 30 ? age : 0 }, logos.map(l => l.src), signature?.src]);
  if (key === drawn) return;
  drawn = key;
  const o = c.overlay;
  o.width = w * dpr; o.height = hh * dpr;
  const x = o.getContext('2d'), side = turn % 180 !== 0;
  x.translate(o.width / 2, o.height / 2); x.rotate(turn * Math.PI / 180);
  const [sw, sh] = side ? [o.height, o.width] : [o.width, o.height];
  x.translate(-sw / 2, -sh / 2);
  // The strip turns with the phone, so held sideways it runs along the left or right edge.
  const strip = drawStamp(x, sw, sh, state.settings, shot, logos, signature)?.map(v => v / dpr);
  c.strip.hidden = !strip;
  if (!strip) return;
  const long = strip[1] - strip[0], [left, top, wide, high] = { 0: [0, strip[0], w, long], 90: [w - strip[1], 0, long, hh], 180: [0, hh - strip[1], w, long], 270: [strip[0], 0, long, hh] }[(turn % 360 + 360) % 360];
  Object.assign(c.strip.style, { left: left + 'px', top: from + top + 'px', width: wide + 'px', height: high + 'px' });
}

async function showLast() {
  const p = store.photos[0], b = p && await store.getFile(p.id + ':thumb'), last = cam.parts.last;
  const old = last.querySelector('img')?.src;
  last.setAttribute('aria-label', 'Photos, ' + store.photos.length);
  last.replaceChildren(b ? h('img', { src: URL.createObjectURL(b), alt: '' }) : '0');
  if (old) URL.revokeObjectURL(old);
}

// Taking photos

function press(withPhone) {
  if (cam.countdown) { clearInterval(cam.timer); cam.countdown = 0; tick(); return; }
  if (busy) return;
  const start = withPhone ? openPhoneCamera : shutter, q = quality();
  if (q === 'GOOD') { start(); return; }
  const [name, body] = {
    NONE: ['No location yet', 'The photo will be saved without coordinates.'],
    OLD: ['Location is old', `It was measured ${core.ageText(ageOf(gps.fix) || 0)} ago. If you have moved since, it will be wrong.`],
    WEAK: ['Location is not precise', (gps.fix?.accuracy != null ? `It may be off by about ${Math.round(gps.fix.accuracy)} m.` : 'Its accuracy is unknown.') + ' Waiting under open sky usually improves it.'],
  }[q];
  ask(name, body, ['Wait'], ['Take photo anyway', start]);
}

function shutter() {
  if (!cam.stream || !cam.video.videoWidth) { toast('The camera is not ready.'); return; }
  cam.countdown = settings().camera.timerSeconds;
  if (!cam.countdown) { capture(); return; }
  tick();
  cam.timer = setInterval(() => { if (--cam.countdown <= 0) { clearInterval(cam.timer); cam.countdown = 0; capture(); } tick(); }, 1000);
}

async function capture() {
  if (busy || !cam.stream) return;
  busy = true;
  tick();
  const s = settings().camera, track = cam.stream.getVideoTracks()[0];
  try {
    if (cam.torch && s.flash === 'ON') { await track.applyConstraints({ advanced: [{ torch: true }] }).catch(() => {}); await new Promise(r => setTimeout(r, 500)); }
    const v = cam.video;
    // Picture, place and direction are read together, at the moment of the photo.
    const shot = currentShot();
    const canvas = photo.grab(v, v.videoWidth, v.videoHeight, { shape: frameShape(), zoom: cam.canZoom ? 1 : cam.zoom, turn: pose.turn, front: cam.front, mirror: cam.front && s.mirrorFront });
    cam.parts.frame.append(h('div.flash', { onanimationend: e => e.target.remove() }));
    if (cam.torch && s.flash === 'ON') track.applyConstraints({ advanced: [{ torch: false }] }).catch(() => {});
    await keep(canvas, shot);
  } catch (e) { fail('Photo not saved')(e); }
  busy = false;
  tick();
}

/** The iPhone's own camera gives a sharper picture, with its flash, zoom and night mode. */
function openPhoneCamera() {
  chooseFile('image/*', async file => {
    busy = true;
    tick();
    try {
      toast('Adding the stamp…');
      const image = await photo.decode(file);
      // The position may have paused while the other camera was open, so give it a moment.
      startGps();
      for (let i = 0; i < 32 && !(gps.fix && ageOf(gps.fix) < 5); i++) await new Promise(r => setTimeout(r, 250));
      // The phone has moved since the photo was taken, so its direction then is not known.
      await keep(photo.grab(image, image.naturalWidth, image.naturalHeight, {}), currentShot(false));
    } catch (e) { fail('Photo not saved')(e); }
    busy = false;
    tick();
  }, cam.front ? 'user' : 'environment');
}

async function keep(canvas, shot) {
  const s = settings(), areaId = state.areaId;
  const made = await photo.finish(canvas, shot, { quality: s.camera.quality / 100, keepClean: s.camera.keepClean, settingsJson: state.settings, logos, signature });
  const t = shot.time, stamp = `${t.year}${pad(t.month)}${pad(t.day)}_${pad(t.hour)}${pad(t.minute)}${pad(t.second)}`;
  const f = shot.fix;
  await store.addPhoto({
    number: shot.number, fileName: (s.naming === 'DATE_ONLY' || !shot.number ? `PAGeoLens_${stamp}_${pad(shot.millis, 3)}` : `${shot.number}_${stamp}`) + '.jpg', takenAt: shot.takenAt,
    latitude: f?.lat ?? null, longitude: f?.lon ?? null, accuracyM: f?.accuracy ?? null, altitudeM: f?.altitude ?? null, altitudeIsMsl: !!f?.msl,
    headingDeg: shot.heading?.degrees ?? null, headingIsTrue: !!shot.heading?.isTrue, fixAgeS: shot.fixAgeS, area: shot.area, user: shot.user, userTitle: shot.userTitle, site: shot.site, category: shot.category, note: shot.note,
    areaWhere: shot.areaCheck?.where ?? null, areaMetres: shot.areaCheck?.metres ?? null,
  }, { stamped: made.stamped, clean: made.clean, thumb: made.thumb }, areaId);
  toast(!made.hasStamp ? 'Saved, but the stamp could not be added.' : !f ? 'Saved without a location' : filled(['Saved', shot.number]).join(' '));
  showLast();
}

// Sharing. The share sheet is how a web app puts pictures into the iPhone's Photos.

async function share(files, ids = []) {
  try {
    if (canShareFiles(files[0])) await navigator.share({ files });
    else for (const f of files) {
      const u = URL.createObjectURL(f);
      h('a', { href: u, download: f.name }).click();
      setTimeout(() => URL.revokeObjectURL(u), 60000);
    }
    if (ids.length) { await store.updatePhotos(ids, { kept: true }); again(); }
  } catch (e) { if (e.name !== 'AbortError') fail('Could not share')(e); }
}
const fileOf = async (p, kind = 'stamped') => { const b = await store.getFile(`${p.id}:${kind}`); return b && new File([b], kind === 'clean' ? p.fileName.replace('.jpg', '_clean.jpg') : p.fileName, { type: 'image/jpeg' }); };
const sizeText = n => n < 1e6 ? Math.max(1, Math.round(n / 1e3)) + ' KB' : (n / 1e6).toFixed(1) + ' MB';

const BATCH = 20; // More at once can run an older iPhone out of memory.
async function savePictures(list) {
  const some = list.slice(-BATCH);
  toast('Preparing…');
  const files = (await Promise.all(some.map(p => fileOf(p)))).filter(Boolean);
  toast('');
  if (!files.length) { toast('The pictures were not found.'); return; }
  // Preparing uses up the first tap, so sharing starts from a second one.
  ask(`${files.length} ${files.length === 1 ? 'photo' : 'photos'} ready`, (isApple ? `Tap Share, then Save ${files.length === 1 ? 'Image' : files.length + ' Images'}.` : 'Choose where to send them.') + (list.length > BATCH ? ` The other ${list.length - BATCH} come next.` : ''),
    ['Cancel'], ['Share', () => share(files, some.map(p => p.id))]);
}

// Pages

const FACES = [['SANS', 'Sans'], ['CONDENSED', 'Condensed'], ['SERIF', 'Serif'], ['MONO', 'Mono']];
const DATUMS = [['WGS84', 'WGS 84'], ['PRS92', 'PRS92'], ['LUZON1911', 'Luzon 1911']];
const ZONES = ['Automatic', 'I', 'II', 'III', 'IV', 'V'].map((z, i) => [i, z]);
let tall = false; // Shape of the sample photo
let stripTab = 'Name';

/** A page with a live sample on top. [content] gets a function that saves a change; pass true to redraw the controls too. */
function stampPage(name, part, content) {
  const canvas = h('canvas'), box = h('div', { class: tall ? 'tall' : '' }, h('img', { src: 'img/scene.jpg', alt: 'Sample photo' }), canvas);
  const paint = () => {
    const w = box.clientWidth, hh = box.clientHeight;
    if (!w) return;
    const k = Math.min(devicePixelRatio, 3);
    canvas.width = w * k; canvas.height = hh * k;
    drawStamp(canvas.getContext('2d'), canvas.width, canvas.height, state.settings, sampleData(), logos, signature);
  };
  let timer;
  const edit = (change, redraw = true) => {
    const s = part ? settings().stamp[part] : settings().stamp;
    typeof change === 'function' ? change(s) : Object.assign(s, change);
    const saved = store.saveSettings();
    clearTimeout(timer);
    timer = setTimeout(() => saved.catch(fail('Not saved')));
    redraw ? again() : paint();
  };
  const watch = new ResizeObserver(paint);
  watch.observe(box);
  leave.push(() => watch.disconnect());
  const flip = link(tall ? 'Show landscape' : 'Show portrait', () => { tall = !tall; again(); }, '');
  return page(name, back, content(part ? settings().stamp[part] : settings().stamp, edit), { top: h('div.sample', null, box, flip) });
}
const textEditor = (t, edit) => [
  pick('Font', FACES, t.face, v => edit(() => { t.face = v; })), slider('Text size', t.size, 50, 250, v => edit(() => { t.size = v; }, false)),
  toggle('Bold', t.bold, v => edit(() => { t.bold = v; }, false)), toggle('Italic', t.italic, v => edit(() => { t.italic = v; }, false)),
  color('Text color', t.color, v => edit(() => { t.color = v; }), v => edit(() => { t.color = v; }, false)), slider('Text transparency', t.transparency, 0, 100, v => edit(() => { t.transparency = v; }, false)),
];
const colorOf = (name, s, key, edit) => color(name, s[key], v => edit({ [key]: v }), v => edit({ [key]: v }, false));
const boxEditor = (b, edit, background = true) => [
  textEditor(b.text, edit), background && color('Background color', b.background, v => edit(() => { b.background = v; }), v => edit(() => { b.background = v; }, false)),
  background && slider('Background transparency', b.backgroundTransparency, 0, 100, v => edit(() => { b.backgroundTransparency = v; }, false)),
];
const live = (name, s, key, min, max, edit, unit) => slider(name, s[key], min, max, v => edit({ [key]: v }, false), unit);
const inStrip = () => small('In the strip, the look comes from Text, strip and yellow line.');

function areaLogos() {
  const a = store.area();
  if (!a) return null;
  const own = !!a.ownLogos, change = on => store.setOwnLogos(on).then(loadStampImages).then(again, fail('The logos could not be changed'));
  return h('div', null, pick('Protected area', state.areas.map(x => [x.id, x.name]), a.id, v => pickArea(v, again)),
    toggle('Own logos for this area', own, on => {
      if (on || !logos.length) return change(on);
      again();
      ask('Use the shared logos?', `The logos of ${a.name} will be removed from the app. Photos already taken stay the same.`, ['Cancel'], ['Use shared', () => change(false)]);
    }, own ? 'Only photos for this area use the logos below.' : 'The logos below are shared by all areas without their own.'));
}
function logoList() {
  const set = change => async file => {
    try {
      const list = await store.logos();
      await change(list, file);
      await store.setLogos(list);
      await loadStampImages();
      again();
    } catch (e) { fail('The logo could not be used')(e); }
  };
  const choose = i => () => chooseFile('image/*', set(async (list, file) => { list[Math.min(i, list.length)] = await photo.readLogo(file); }));
  return h('div', { style: 'padding:10px 0' }, logos.map((l, i) => h('div.logo', null, h('img', { src: l.src, alt: 'Logo ' + (i + 1) }), h('div', null, h('div', null, 'Logo ' + (i + 1)), h('div', null,
    link('Change', choose(i), 'start', `Change logo ${i + 1}`), i > 0 && link('Move up', set(list => { [list[i - 1], list[i]] = [list[i], list[i - 1]]; }), '', `Move up logo ${i + 1}`), link('Remove', set(list => { list.splice(i, 1); }), '', `Remove logo ${i + 1}`))))),
  logos.length < 3 && h('div.row', null, h('span', null, logos.length ? 'Another logo' : 'Office logo', h('br'), h('small', null, 'Up to 3 logos, JPG or PNG. A transparent PNG looks best.')), link(logos.length ? 'Add logo' : 'Choose', choose(logos.length), '')));
}

function signaturePad() {
  const c = h('canvas.sign', { 'aria-label': 'Sign here' });
  const x = c.getContext('2d');
  let last = null, any = false;
  const at = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height]; };
  const line = (a, b) => { x.beginPath(); x.moveTo(...a); x.lineTo(...b); x.stroke(); };
  const clear = () => { c.width = c.clientWidth * 2; c.height = c.clientHeight * 2; x.lineWidth = c.width / 90; x.lineCap = x.lineJoin = 'round'; any = false; };
  requestAnimationFrame(clear);
  c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); last = at(e); line(last, last); any = true; e.preventDefault(); });
  c.addEventListener('pointermove', e => { if (!last) return; for (const p of e.getCoalescedEvents?.() || [e]) { const q = at(p); line(last, q); last = q; } });
  for (const t of ['pointerup', 'pointercancel']) c.addEventListener(t, () => { last = null; });
  return [c, h('div', { style: 'display:flex;justify-content:space-between' }, link('Clear', clear), link('Save signature', () => any && photo.trimmed(c).then(saveSignature).catch(fail('The signature could not be saved')), ''))];
}
async function saveSignature(blob) {
  if (blob === null) { toast('No signature was found in the picture.'); return; }
  await store.putFile('signature' + state.userId, blob);
  await loadStampImages();
  again();
}

const saved = () => store.save().catch(fail('Not saved'));
const edit = change => { Object.assign(state, change); saved(); };
const pinField = (name, set) => field(name, '', (v, e) => { e.value = v = v.replace(/\D/g, ''); set(v); }, { max: 8, type: 'password', inputmode: 'numeric' });

/** Slows guessing down: after five wrong tries it waits 30 seconds. */
let wrong = 0, waitUntil = 0;
function pinPage(user, onBack, onOk, intro, extra) {
  let pin = '';
  const says = h('p.bad', { role: 'alert' }), button = main('Continue', async () => {
    const left = Math.ceil((waitUntil - performance.now()) / 1000);
    if (left > 0) { says.textContent = `Too many tries. Wait ${left} s.`; return; }
    button.disabled = true;
    const ok = await store.pinMatches(pin, user.pin);
    button.disabled = false;
    if (ok) { wrong = 0; unlocked = user.id; onOk(); return; }
    if (++wrong % 5 === 0) waitUntil = performance.now() + 30000;
    says.textContent = 'That PIN is not right.';
  });
  return page('Enter PIN', onBack, [intro && small(intro), pinField('PIN for ' + user.name, v => { pin = v; }), says, button, extra]);
}

function detailFields(v, set, recent = []) {
  const tips = h('div'), tip = () => {
    const list = [...new Set(recent)].filter(s => s && s !== v.site && s.toLowerCase().includes(v.site.toLowerCase())).slice(0, 3);
    tips.replaceChildren(list.length ? chips(list, '', s => { set({ site: s }); site.querySelector('input').value = s; tip(); }) : '');
  };
  const site = field('Station or site', v.site, s => { set({ site: s }); tip(); }, { max: 80 });
  tip();
  const cats = h('div');
  const drawCats = () => cats.replaceChildren(chips(core.photoCategories(), v.category, c => { set({ category: c === v.category ? '' : c }); drawCats(); }));
  drawCats();
  return [site, tips, small('Category'), cats, field('Note', v.note, s => set({ note: s }), { max: 200, lines: 3 })];
}

const dayTitle = d => { const [y, m, n] = d.split('-').map(Number); return core.dateSample('LONG', { year: y, month: m, day: n, hour: 0, minute: 0, second: 0, offsetMinutes: 0 }); };
const list = { query: '', filter: 'All', selecting: false, chosen: new Set() };

const pages = {
  install: () => page('Install app', back, [installSteps(), small('Save your photos out first. Photos taken in the browser do not move to the installed app.', 'warn')]),
  settings() {
    const s = settings(), st = s.stamp, to = name => () => go(name);
    return page('Settings', back, [
      update && h('div.note', null, 'A new version is ready.', main('Update now', () => update.postMessage('update'))),
      !installed && h('div.note', null, 'PA GeoLens is running in the browser.', main('Install app', () => install(() => go('install')))),
      section('Stamp'), nav('Text, strip and yellow line', '', to('strip')), nav('Logos', onOff(st.logo.show), to('logos')), nav('Date and time', onOff(st.date.show), to('date')),
      nav('Location', st.location.show ? DATUMS.find(d => d[0] === st.location.datum)[1] : 'Off', to('location')), nav('Compass', onOff(st.compass.show), to('compass')), nav('Signature', onOff(st.signature.show), to('signature')), nav('Photo details on the stamp', '', to('onStamp')),
      link('Reset stamp to default', () => ask('Reset the stamp?', 'Colors, sizes, positions and formats return to the default design. Your logos and signatures stay.', ['Cancel'], ['Reset', () => store.resetStamp().then(again, fail('Not saved'))])),
      section('Camera and location'), nav('Photo', RATIOS.find(r => r[0] === s.camera.ratio)[1], to('photoSettings')), nav('GPS accuracy', `Warn above ${s.warnAboveM} m`, to('gps')),
      section('People and files'), nav('Users', '', to('users')), nav('Protected areas', '', to('areas')), nav('File name', s.naming === 'DATE_ONLY' ? 'Date only' : 'Number and date', to('files')), nav('Setup file', '', to('setupFile')),
      section('App'), choice('Theme', [['DARK', 'Dark'], ['LIGHT', 'Light'], ['SYSTEM', 'System']], s.theme, v => { s.theme = v; store.saveSettings().catch(fail('Not saved')); setTheme(); again(); }), small('Light is easier to read in strong sun.'),
      nav('Storage and privacy', '', to('about')),
    ]);
  },
  strip: () => stampPage('Text, strip and line', 'strip', (s, edit) => [
    choice(null, ['Name', 'Details', 'Strip', 'Line'].map(t => [t, t]), stripTab, t => { stripTab = t; again(); }),
    stripTab === 'Name' ? [small('The protected area name.'), textEditor(s.title, edit)]
      : stripTab === 'Details' ? [small('Date, location, user and other details in the strip.'), textEditor(s.details, edit)]
        : stripTab === 'Strip' ? [colorOf('Background color', s, 'background', edit), live('Background transparency', s, 'transparency', 0, 100, edit), toggle('Place at the top', s.atTop, v => edit({ atTop: v }, false))]
          : [toggle('Show line', s.line, v => edit({ line: v }, false)), colorOf('Line color', s, 'lineColor', edit), live('Line thickness', s, 'lineThickness', 1, 20, edit, ''), live('Line transparency', s, 'lineTransparency', 0, 100, edit),
            toggle('Show dividers', s.dividers, v => edit({ dividers: v }, false)), colorOf('Divider color', s, 'dividerColor', edit)],
  ]),
  logos: () => stampPage('Logos', 'logo', (s, edit) => [
    toggle('Show logos', s.show, v => edit({ show: v }, false)), areaLogos(), logoList(), live('Size', s, 'size', 50, 300, edit), live('Transparency', s, 'transparency', 0, 100, edit),
    choice('Shape', ['ORIGINAL', 'ROUNDED', 'CIRCLE'].map(v => [v, title(v)]), s.shape, v => edit({ shape: v })), place(s.place, v => edit({ place: v })),
  ]),
  date: () => stampPage('Date and time', 'date', (s, edit) => {
    const t = sampleData().time;
    return [
      toggle('Show date and time', s.show, v => edit({ show: v }, false)), pick('Date format', ['DAY_MONTH_YEAR', 'LONG', 'ISO', 'US', 'DAY_FIRST'].map(v => [v, core.dateSample(v, t)]), s.date, v => edit({ date: v }, false)),
      pick('Time format', ['AM_PM', 'AM_PM_SECONDS', 'H24', 'H24_SECONDS', 'HIDDEN'].map(v => [v, core.timeSample(v, t) || 'No time']), s.time, v => edit({ time: v }, false)),
      toggle('Show time zone', s.showOffset, v => edit({ showOffset: v }, false)), place(s.place, v => edit({ place: v })), s.place === 'STRIP' ? inStrip() : boxEditor(s.box, edit),
    ];
  }),
  location: () => stampPage('Location', 'location', (s, edit) => {
    const formats = [['DD', 'DD'], ['DMS', 'DMS'], ['DDM', 'DDM'], ['GRID', s.datum === 'WGS84' ? 'UTM' : 'Zone grid'], ...(s.datum === 'WGS84' ? [['MGRS', 'MGRS']] : [])];
    return [
      toggle('Show location', s.show, v => edit({ show: v }, false)), choice('Coordinate system', DATUMS, s.datum, v => edit({ datum: v, format: s.format === 'MGRS' ? 'GRID' : s.format })),
      s.datum === 'LUZON1911' && small('The standard conversion is good to about 17 m. Do not use it for surveys.', 'warn'), choice('Format', formats, s.format, v => edit({ format: v })),
      s.datum !== 'WGS84' && s.format === 'GRID' && pick('Zone', ZONES, s.zone, v => edit({ zone: v }, false)), toggle('Show accuracy', s.accuracy, v => edit({ accuracy: v }, false)), toggle('Show altitude', s.altitude, v => edit({ altitude: v }, false)),
      place(s.place, v => edit({ place: v })), s.place === 'STRIP' ? inStrip() : boxEditor(s.box, edit),
    ];
  }),
  compass: () => stampPage('Compass', 'compass', (s, edit) => [
    toggle('Show compass', s.show, v => edit({ show: v }, false)), choice('Design', [['DIAL', 'Dial'], ['ARROW', 'Arrow'], ['TEXT', 'Text only']], s.design, v => edit({ design: v })), place(s.place, v => edit({ place: v })),
    s.place === 'STRIP' && s.design === 'TEXT' ? inStrip() : [live('Size', s, 'size', 50, 300, edit), live('Transparency', s, 'transparency', 0, 100, edit), s.place !== 'STRIP' && live('Box transparency', s, 'boxTransparency', 0, 100, edit)], choice('North', [[true, 'True'], [false, 'Magnetic']], s.trueNorth, v => edit({ trueNorth: v })),
    small('True north needs a GPS location. Without one, the magnetic direction is shown and marked “mag”.'), !motion && small('The compass is off because motion access was not allowed. Close the app, open it again and choose Allow.', 'warn'),
  ]),
  signature: () => stampPage('Signature', 'signature', (s, edit) => [
    toggle('Show signature', s.show, v => edit({ show: v }, false)),
    !store.user() ? small('Choose a user first. Each user has their own signature.', 'warn') : [
      small(`Signature of ${store.user().name}. It is only a picture and does not prove who took a photo.`),
      signature ? second('Remove signature', () => store.putFile('signature' + state.userId, null).then(loadStampImages).then(again, fail('Not removed'))) : signaturePad(),
      link('Use a photo of a signature', () => chooseFile('image/*', f => photo.readSignature(f).then(saveSignature).catch(fail('The signature could not be used')))),
    ],
    toggle('Show name and position', s.showName, v => edit({ showName: v }, false)), live('Size', s, 'size', 50, 300, edit), live('Signature transparency', s, 'transparency', 0, 100, edit), place(s.place, v => edit({ place: v }), 'BOTTOM_RIGHT'),
    section(s.place === 'STRIP' ? 'Name text and ink color' : 'Name text, ink color and background'), boxEditor(s.box, edit, s.place !== 'STRIP'),
  ]),
  onStamp: () => stampPage('Details on the stamp', 'details', (s, edit) => [
    [['area', 'Protected area'], ['user', 'User name'], ['site', 'Station or site'], ['category', 'Category'], ['number', 'Photo number'], ['note', 'Note']].map(([k, name]) => toggle(name, s[k], v => edit({ [k]: v }, false))),
    small('All details are saved with the photo even when they are not on the stamp.'),
  ]),
  photoSettings() {
    const s = settings().camera, set = change => { Object.assign(s, change); store.saveSettings().catch(fail('Not saved')); };
    const near = [80, 93, 98].reduce((a, b) => Math.abs(b - s.quality) < Math.abs(a - s.quality) ? b : a);
    const v = cam.video;
    return page('Photo', back, [
      choice('Ratio', RATIOS, s.ratio, r => { const was = wide(); set({ ratio: r }); if (was !== wide()) startCamera(); again(); }),
      v?.videoWidth > 0 && nav('Live camera picture', `${(v.videoWidth * v.videoHeight / 1e6).toFixed(0)} MP, ${v.videoWidth} × ${v.videoHeight}`),
      small(`For the sharpest photos, tap ${isApple ? 'iPhone' : 'Phone'} at the top of the camera screen. It opens the phone's own camera and adds the stamp afterwards. Those photos have no compass direction, because the phone moves before the photo comes back.`),
      choice('Quality', [[80, 'Small file'], [93, 'High'], [98, 'Best']], near, q => { set({ quality: q }); again(); }),
      toggle('Keep a copy without stamps', s.keepClean, x => set({ keepClean: x }), 'Uses more space. Needed to hide exact locations later.'), toggle('Mirror front camera photos', s.mirrorFront, x => set({ mirrorFront: x })),
      toggle('Grid lines', s.grid, x => set({ grid: x })), toggle('Level line', s.level, x => set({ level: x })), toggle('Small map', s.map, x => set({ map: x }), 'Shows if you are inside the protected area. Needs a boundary file for the area. The map is not on the photo.'), choice('Timer', [[0, 'Off'], [3, '3 s'], [10, '10 s']], s.timerSeconds, x => { set({ timerSeconds: x }); again(); }),
    ]);
  },
  gps: () => page('GPS accuracy', back, [
    slider('Warn when accuracy is worse than', settings().warnAboveM, 3, 100, v => { settings().warnAboveM = v; store.saveSettings().catch(fail('Not saved')); }, ' m'),
    small('Phones usually reach 3 to 10 m under open sky, and 10 to 30 m under thick forest. You can always take the photo anyway.'), small('Locations older than 30 seconds also give a warning. After 5 minutes they are not used.'),
    section('Area check'), small('With a boundary file, each photo also records if it was taken inside or outside the protected area. A false location inside the area still counts as inside.'),
  ]),
  map() {
    const a = store.area(), here = quality() === 'NONE' ? null : gps.fix;
    if (!ground) return page('Map', back, [
      h('p', null, a ? `${a.name} has no boundary yet.` : 'Choose a protected area first.'), a && boundaryHelp(),
      a ? main('Add boundary file', () => addBoundary(a, again)) : main('Choose protected area', () => go('details')), here && mapsButton(here.lat, here.lon),
    ]);
    const now = () => { const me = quality() === 'NONE' ? null : gps.fix; return { me, where: areaCheck(me)?.where }; };
    const [picture, paint] = map.bigMap(a.name, ground, now, store.photos.filter(p => p.area === a.name && p.latitude != null).map(p => ({ lat: p.latitude, lon: p.longitude })));
    const card = h('div.mapcard');
    let last;
    const refresh = () => {
      refreshGps();
      const { me } = now(), key = JSON.stringify(me && [me.lat, me.lon, me.accuracy]);
      if (key === last) return;
      last = key;
      const c = areaCheck(me);
      card.replaceChildren(h('b', { class: c ? map.whereClass(c.where) : 'warn' }, c ? core.areaLabel(c.where) : 'No GPS position yet'), h('div', null, a.name),
        ...[c && small(core.areaText(c.where, c.metres)), me?.accuracy != null && small(`GPS accuracy ±${Math.round(me.accuracy)} m`), c?.where === 'OUTSIDE' && main('Change protected area', () => go('details')), me && mapsButton(me.lat, me.lon)].flat().filter(Boolean));
      paint();
    };
    const size = new ResizeObserver(paint), timer = setInterval(refresh, 500);
    size.observe(picture);
    leave.push(() => { size.disconnect(); clearInterval(timer); });
    refresh();
    const e = page('Map', back, null, { top: picture, foot: card, action: link('Options', () => mapOptions(a)) });
    e.classList.add('mappage');
    return e;
  },
  files: () => page('File name', back, [
    choice(null, [['NUMBER_AND_DATE', 'Number and date'], ['DATE_ONLY', 'Date only']], settings().naming, v => { settings().naming = v; store.saveSettings().catch(fail('Not saved')); again(); }),
    small(settings().naming === 'DATE_ONLY' ? 'Example: PAGeoLens_20261228_080509_123.jpg' : 'Example: PA-0042_20261228_080509.jpg'), small('This applies to new photos only.'),
  ]),
  setupFile: () => page('Setup file', back, [
    small("Save this phone's stamp design, camera settings, and the chosen protected area with its logos and boundary to a file. Load it on other phones, iPhone or Android, so everyone's photos look the same. Make one file for each area."), small('Users, PINs, signatures and photos are not included.'),
    main('Save setup file', saveSetup), second('Load setup file', () => loadSetup(again)), small('Loading replaces the current settings on this phone.'),
  ]),
  about() {
    const used = h('span.small', null, '…');
    navigator.storage?.estimate?.().then(e => { used.textContent = sizeText(e.usage || 0); });
    const offlineText = h('span.small', null, '…');
    worksOffline().then(ok => { offlineText.textContent = ok ? 'Yes' : 'Not yet, keep it open with internet'; });
    const waiting = store.photos.filter(p => !p.kept).length;
    return page('Storage and privacy', back, [
      h('div.row', null, h('span', null, 'Works offline'), offlineText),h('div.row', null, h('span', null, 'Space used'), used), h('div.row', null, h('span', null, 'Photos only in this app'), h('span.small', null, '' + waiting)),
      small('Photos, names and locations stay on this phone. The app has no account and sends nothing.'),
      small('Save your photos to Photos or Files after each patrol. Deleting the app icon, or clearing Safari website data, also deletes the photos kept inside the app.', 'warn'),
      small('Luzon 1911 is good to about 17 m. PRS92 and Luzon 1911 are not for survey work.'), h('p', null, h('a', { href: 'LICENSES.txt', target: '_blank', style: 'color:var(--main)' }, 'Open-source licenses')),
    ]);
  },
  details: () => page('Photo details', back, [
    pick('Protected area', [[null, 'Not set'], ...state.areas.map(a => [a.id, a.name])], state.areaId, v => pickArea(v, again)), link('Add or edit protected areas', () => go('areas')),
    nav('User', store.user()?.name || 'Not set', () => go('users')), detailFields(state, edit, store.photos.map(p => p.site)), toggle('Keep the note', state.keepNote, v => edit({ keepNote: v }), 'Off clears it after each photo'),
    h('div.row', null, h('span', null, 'Next photo number'), h('span.small', null, store.numberOf(store.area()) || 'None')), store.area() && nav('Boundary map', ground ? 'Added' : 'Not added', () => go('map')), main('Done', back),
  ]),
  areas: () => page('Protected areas', back, [state.areas.map(a => nav(a.name, a.prefix, () => go('area', { id: a.id }))), !state.areas.length && small('Add the protected area you work in.'), second('Add protected area', () => go('area'))]),
  area({ id }) {
    const a = state.areas.find(x => x.id === id), v = { name: a?.name || '', prefix: a?.prefix || '' };
    const prefix = field('Photo number prefix', v.prefix, (p, e) => { e.value = v.prefix = core.tidyPrefix(p); }, { max: 10, autocapitalize: 'characters' });
    const button = main('Save', () => { const key = store.saveArea(id, v.name, v.prefix); pickArea(a ? state.areaId : key, back); }, !!v.name.trim());
    return page(a ? 'Edit protected area' : 'Add protected area', back, [
      field('Protected area', v.name, n => { if (!a && v.prefix === core.prefixFor(v.name)) prefix.querySelector('input').value = v.prefix = core.prefixFor(n); v.name = n; button.disabled = !n.trim(); }), prefix, button,
      !a ? small('After saving, open it again here to add its boundary.') : [
        section('Boundary'), a.boundary ? h('div', null, 'Added') : boundaryHelp(), second(a.boundary ? 'Replace boundary file' : 'Add boundary file', () => addBoundary(a, again)),
        a.boundary && link('Remove boundary', () => removeBoundary(a), 'start bad'),
      ],
      a && a.id !== state.areaId && link('Remove from list', () => store.deleteArea(a.id).then(back, fail('Not removed')), 'start bad'),
    ]);
  },
  users() {
    const open = async (u, change) => {
      if (change) { go('user', { id: u.id }); return; }
      edit({ userId: u.id }); unlocked = u.id;
      await loadStampImages();
      back();
    };
    const choose = (u, change) => { if (!u.pin || unlocked === u.id) open(u, change); else go('pin', { id: u.id, change }); };
    return page('Who is using this phone?', back, [
      state.users.map(u => {
        const on = u.id === state.userId;
        return h('div.person', null, h('button', { onclick: () => choose(u, false), 'aria-pressed': '' + on }, h('span.dot', { class: on ? 'on' : '' }, initials(u.name)),
          h('span', null, u.name, h('br'), h('small', null, filled([on && 'Current user', u.title, u.pin && 'PIN'].map(x => x || '')).join(', ')))), link('Edit', () => choose(u, true), '', 'Edit ' + u.name));
      }),
      !state.users.length && small('Add yourself so your name appears on your photos.'), second('Add user', () => go('user')),
    ]);
  },
  pin({ id, change }) {
    const u = state.users.find(x => x.id === id);
    // Back to the user list first, then on to what was asked for.
    return pinPage(u, back, () => { addEventListener('popstate', () => { if (change) go('user', { id }); else { edit({ userId: id }); loadStampImages().then(back); } }, { once: true }); back(); });
  },
  user({ id }) {
    const u = state.users.find(x => x.id === id), v = { name: u?.name || '', title: u?.title || '', use: !!u?.pin, pin: '', again: '' };
    const differ = h('p.bad'), pins = h('div'), button = main('Save', async () => {
      button.disabled = true;
      const pin = !v.use ? null : v.pin ? await store.makePin(v.pin) : u.pin;
      const key = store.saveUser(id, { name: v.name, title: v.title, pin });
      if (!u) state.userId = key;
      unlocked = key;
      saved();
      await loadStampImages();
      back();
    });
    const check = () => {
      const same = v.pin === v.again, ok = !v.use || u?.pin && !v.pin && !v.again || v.pin.length >= 4 && same;
      differ.textContent = v.use && v.again && !same ? 'The two PINs are different.' : '';
      button.disabled = !(v.name.trim() && ok);
    };
    const drawPins = () => pins.replaceChildren(...(v.use ? [pinField(u?.pin ? 'New PIN (leave empty to keep)' : 'PIN, 4 to 8 digits', p => { v.pin = p; check(); }), pinField('PIN again', p => { v.again = p; check(); })] : []));
    drawPins(); check();
    return page(u ? 'Edit user' : 'Add user', back, [
      field('Name', v.name, n => { v.name = n; check(); }, { max: 60 }), field('Position title (optional)', v.title, t => { v.title = t; }, { max: 60 }),
      toggle('Protect with a PIN', v.use, on => { Object.assign(v, { use: on, pin: '', again: '' }); drawPins(); check(); }, 'Stops others from using this name and signature. A forgotten PIN cannot be recovered.'), pins, differ, button,
      u && link('Remove user', () => ask(`Remove ${u.name}?`, 'Their signature is deleted from this phone. Photos already taken stay.', ['Cancel'], ['Remove', () => store.deleteUser(id).then(loadStampImages).then(back, fail('Not removed')), 'bad']), 'start bad'),
    ]);
  },

  photos() {
    const { photos } = store, l = list;
    const OUT = core.areaLabel('OUTSIDE'), all = ['All', 'Today', ...(photos.some(p => p.areaWhere === 'OUTSIDE') ? [OUT] : []), ...core.photoCategories().filter(c => photos.some(p => p.category === c))];
    if (!all.includes(l.filter)) l.filter = 'All';
    const results = h('div'), foot = h('div'), head = h('h1'), action = h('span');
    let shown = [];
    const draw = () => {
      const ids = new Set(core.findPhotos(photos, l.query, all.indexOf(l.filter) > 1 && l.filter !== OUT ? l.filter : null, l.filter === 'Today' ? iso(new Date()).slice(0, 10) : null));
      shown = photos.filter(p => ids.has(p.id) && (l.filter !== OUT || p.areaWhere === 'OUTSIDE'));
      const days = Object.groupBy ? Object.groupBy(shown, p => p.takenAt.slice(0, 10)) : shown.reduce((o, p) => { (o[p.takenAt.slice(0, 10)] ||= []).push(p); return o; }, {});
      results.replaceChildren(...(shown.length ? Object.entries(days).flatMap(([d, ps]) => [section(dayTitle(d)), ...ps.map(row)]) : [small(photos.length ? 'No photos match.' : 'No photos yet. Photos you take with PA GeoLens appear here.')]));
      drawEnds();
    };
    const drawEnds = () => {
      const chosen = photos.filter(p => l.chosen.has(p.id)), every = shown.length > 0 && shown.every(p => l.chosen.has(p.id));
      head.textContent = l.selecting ? `${chosen.length} selected` : 'Photos';
      action.replaceChildren(l.selecting ? link(every ? 'Clear' : 'Select all', () => { shown.forEach(p => every ? l.chosen.delete(p.id) : l.chosen.add(p.id)); draw(); }, '') : '');
      foot.replaceChildren(...(!photos.length ? [] : l.selecting ? [
        h('div.pair', null, h('button.button.second', { disabled: !chosen.length, onclick: () => savePictures(chosen) }, isApple ? 'Save to Photos' : 'Share photos'), main('Export ' + chosen.length, () => go('export', { ids: chosen.map(p => p.id) }), chosen.length > 0)),
        chosen.length > 0 && link(`Delete ${chosen.length} from this app`, () => remove(chosen), 'start bad'),
      ].filter(Boolean) : [main('Select and export', () => { l.selecting = true; l.chosen = new Set(shown.map(p => p.id)); draw(); })]));
    };
    const row = p => {
      const thumb = h('i'), tick = l.selecting && h('span.tick', { class: l.chosen.has(p.id) ? 'on' : '' }, l.chosen.has(p.id) ? '✓' : '');
      const e = h('button.photo', { 'aria-pressed': l.selecting ? '' + l.chosen.has(p.id) : null, onclick: () => {
        if (!l.selecting) { go('photo', { id: p.id }); return; }
        const on = !l.chosen.delete(p.id);
        if (on) l.chosen.add(p.id);
        tick.className = 'tick' + (on ? ' on' : ''); tick.textContent = on ? '✓' : ''; e.setAttribute('aria-pressed', '' + on);
        drawEnds();
      } }, tick, thumb, h('span', null, filled([p.number, p.category]).join(', ') || p.area || 'Photo', h('br'), h('small', null, filled([p.site, p.takenAt.slice(11, 16)]).join(', '), h('br'),
        p.latitude == null ? h('span.bad', null, 'No location') : `±${p.accuracyM == null ? '?' : Math.round(p.accuracyM)} m`, p.user && ', ' + p.user, !p.kept && h('span.warn', null, ', not saved out'), p.areaWhere === 'OUTSIDE' && [h('br'), h('span.bad', null, OUT)])));
      seen.observe(e); e.load = async () => { const b = await store.getFile(p.id + ':thumb'); if (b && thumb.isConnected) thumb.replaceWith(h('img', { src: urls(b), alt: '' })); };
      return e;
    };
    // Pictures load only when their row comes near the screen.
    const seen = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { seen.unobserve(e.target); e.target.load(); } }), { rootMargin: '300px' });
    leave.push(() => seen.disconnect());
    const waiting = photos.filter(p => !p.kept);
    draw();
    const s = page('', () => { if (l.selecting) { l.selecting = false; l.chosen.clear(); draw(); } else back(); }, [
      photos.length > 0 && [
        waiting.length > 0 && h('div.note', null, `${waiting.length} ${waiting.length === 1 ? 'photo is' : 'photos are'} only in this app.`, second(isApple ? 'Save to iPhone Photos' : 'Share or save', () => savePictures(waiting))),
        field('Search note, site or user', l.query, q => { l.query = q; draw(); }, { max: 60, type: 'search' }), filterChips(all, draw),
      ], results,
    ], { action, foot });
    s.querySelector('h1').replaceWith(head);
    return s;
  },
  photo({ id }) {
    const p = store.photos.find(x => x.id === id);
    if (!p) return page('Photo', back, small('This photo was deleted.'));
    const picture = h('div'), both = [];
    const button = main('Share', () => share([both[0]], [id]), false);
    Promise.all([fileOf(p), fileOf(p, 'clean')]).then(([a, b]) => {
      if (!a) { picture.replaceChildren(h('p.bad', null, 'The picture was not found. Its details are still here.')); return; }
      both.push(a, b);
      picture.replaceChildren(h('img.big', { src: urls(a), alt: 'Photo ' + p.number }));
      button.disabled = false;
    }).catch(fail('The picture could not be opened'));
    const facts = [['Taken', p.takenAt.replace('T', ' ')], ['Area', p.area], ['Site', p.site], ['Category', p.category], ['Note', p.note], ['User', filled([p.user, p.userTitle]).join(', ')]];
    if (p.latitude == null) facts.push(['Location', 'None recorded']); else {
      facts.push(['WGS 84', core.coordinates(p.latitude, p.longitude, 'WGS84', 'DD', 0).value]);
      if (core.isInPhilippines(p.latitude, p.longitude)) for (const [d, name] of DATUMS.slice(1)) { const c = core.coordinates(p.latitude, p.longitude, d, 'GRID', 0); facts.push([name, c.label.replace(name, '').trim() + '\n' + c.value]); }
      if (p.accuracyM != null) facts.push(['Accuracy', `±${Math.round(p.accuracyM)} m`]);
      if (p.altitudeM != null) facts.push(['Altitude', Math.round(p.altitudeM) + ' m' + (p.altitudeIsMsl ? '' : ' (GPS height)')]);
    }
    if (p.headingDeg != null) facts.push(['Facing', core.headingText(p.headingDeg) + (p.headingIsTrue ? '' : ' (magnetic)')]);
    if (p.areaWhere) facts.push(['Area check', core.areaText(p.areaWhere, p.areaMetres)]);
    const still = h('div'), home = state.areas.find(a => a.name === p.area && a.boundary);
    if (home && p.latitude != null) store.boundaryText(home.id).then(t => {
      const g = map.ground(t), c = h('canvas.photomap', { role: 'img', 'aria-label': "Map of the photo's location" }), me = { lat: p.latitude, lon: p.longitude, accuracy: p.accuracyM };
      if (!g || !still.isConnected) return;
      still.append(c);
      map.draw(c, g, map.wholeArea(g, me, c.clientWidth, c.clientHeight, 24), me, p.areaWhere);
    }).catch(e => console.error(e));
    facts.push(['Clean copy', p.hasClean ? 'Saved' : 'None']);
    return page(p.number || 'Photo', back, [
      picture, h('div.pair', null, second('Edit details', () => go('editPhoto', { id })), button), isApple && small('To put it in the iPhone Photos app, tap Share, then Save Image.'),
      h('dl.facts', null, facts.filter(f => f[1]).map(([k, v]) => [h('dt', null, k), h('dd', null, v)])), still, p.latitude != null && mapsButton(p.latitude, p.longitude), p.hasClean && link('Share the clean copy', () => both[1] && share([both[1]])), h('br'), link('Delete from this app', () => remove([p], back), 'start bad'),
    ]);
  },
  editPhoto({ id }) {
    const p = store.photos.find(x => x.id === id), v = { site: p.site, category: p.category, note: p.note };
    return page('Edit details', back, [small('This changes the record and exports. The stamp already on the photo stays the same.'), detailFields(v, c => Object.assign(v, c)), main('Save', () => store.updatePhotos([id], v).then(back, fail('Not saved')))]);
  },
  export({ ids }) {
    const l = pages.export.now ||= { format: 'PDF', pictures: 'STAMPED', hide: false };
    const chosen = store.photos.filter(p => ids.includes(p.id)), dates = chosen.map(p => p.takenAt.slice(0, 10)).sort();
    const button = main('Make file', async () => {
      button.disabled = true;
      const text = button.textContent;
      try {
        const r = await photo.makeExport(chosen, l.format, l.pictures, l.hide, (i, n) => { button.textContent = `Working, ${i + 1} of ${n}`; });
        const notes = filled([`${r.file.name}, ${sizeText(r.file.size)}.`, r.withheld ? `${r.withheld} ${l.format === 'KMZ' ? 'without a location left out.' : 'left out because no clean copy exists.'}` : '', r.missing ? `${r.missing} pictures not found.` : '']);
        ask('File ready', notes.join(' '), ['Cancel'], [canShareFiles(r.file) ? 'Share or save' : 'Download', () => share([r.file])]);
      } catch (e) { fail('Export failed')(e); }
      button.textContent = text;
      button.disabled = false;
    }, chosen.length > 0);
    return page('Export', back, [
      h('div', null, `${chosen.length} ${chosen.length === 1 ? 'photo' : 'photos'}`), dates.length > 0 && small(dates[0] === dates.at(-1) ? dayTitle(dates[0]) : `${dayTitle(dates[0])} to ${dayTitle(dates.at(-1))}`),
      section('Format'), Object.entries(photo.FORMATS).map(([k, [name, detail]]) => h('button.radio', { class: l.format === k ? 'on' : '', role: 'radio', 'aria-checked': '' + (l.format === k), disabled: l.hide && k === 'KMZ', onclick: () => { l.format = k; again(); } }, h('i'), h('span', null, name, h('br'), h('small', null, l.hide && k === 'KMZ' ? 'Needs locations' : detail)))),
      l.format === 'ZIP' && !l.hide && choice('Pictures', [['STAMPED', 'Stamped'], ['CLEAN', 'Clean'], ['BOTH', 'Both']], l.pictures, v => { l.pictures = v; again(); }),
      section('Privacy'), toggle('Hide exact location', l.hide, v => { l.hide = v; if (v && l.format === 'KMZ') l.format = 'PDF'; again(); }, 'For nests, rare plants and other sensitive records. Uses clean copies and removes coordinates and hidden photo data. Check notes and site names yourself.'), button,
    ]);
  },
};
const filterChips = (all, draw) => { const e = h('div'); const paint = () => e.replaceChildren(chips(all, list.filter, f => { list.filter = f; paint(); draw(); })); paint(); return e; };

function remove(chosen, then = again) {
  const n = chosen.length, out = chosen.filter(p => !p.kept).length;
  ask(`Delete ${n === 1 ? 'this photo' : n + ' photos'}?`, (out ? `${out === n ? (n === 1 ? 'It was' : 'They were') : out + ' of them were'} never saved outside this app and will be lost. ` : 'Copies you saved elsewhere stay. ') + 'The records are deleted too.', ['Cancel'],
    ['Delete', () => store.deletePhotos(chosen.map(p => p.id)).then(() => { list.chosen.clear(); list.selecting = false; showLast(); then(); }, fail('Not deleted')), 'bad']);
}

// Setup file

const bytesToText = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(s); };
async function saveSetup() {
  try {
    const pictures = await Promise.all((await store.logos()).map(async b => bytesToText(new Uint8Array(await b.arrayBuffer()))));
    const text = core.writeSetup(state.settings, store.area()?.name || '', store.area()?.prefix || '', pictures, store.area()?.boundary ? await store.boundaryText(state.areaId) : '');
    const type = 'application/json', file = new File([text], `pageolens-setup-${iso(new Date()).slice(0, 10)}.json`, { type });
    // Some phones refuse to share .json, but accept the same file as plain text.
    const plain = new File([text], file.name.replace('.json', '.txt'), { type: 'text/plain' });
    ask('Setup file ready', 'Send it to the other phones, or save it to Files.', ['Cancel'], ['Share or save', () => share([canShareFiles(file) || !canShareFiles(plain) ? file : plain])]);
  } catch (e) { fail('The setup file could not be saved')(e); }
}
function loadSetup(then) {
  chooseFile('.json,.txt,application/json,text/plain', async f => {
    try {
      if (f.size > 24e6) throw new Error('it is too large');
      const s = core.readSetup(await f.text());
      if (!s) throw new Error('it is not a PA GeoLens setup file');
      const pictures = [];
      for (const t of s.logos) try { pictures.push(await photo.readLogo(new Blob([Uint8Array.from(atob(t.replace(/\s/g, '')), c => c.charCodeAt(0))]))); } catch (e) { console.error(e); }
      Object.assign(settings(), JSON.parse(s.settings));
      if (s.area) state.areaId = state.areas.find(a => a.name.toLowerCase() === s.area.toLowerCase())?.id ?? store.saveArea(null, s.area, s.prefix);
      await store.saveSettings();
      // A file made for one area brings that area's logos and leaves those of the others alone.
      if (pictures.length) { if (s.area) await store.setOwnLogos(true); await store.setLogos(pictures); }
      if (s.area && s.boundary) await keepBoundary(store.area(), s.boundary); else await loadGround();
      await loadStampImages();
      setTheme();
      toast('Setup loaded');
      then(s);
    } catch (e) { fail('The setup file could not be used')(e); }
  });
}

// Opening

const only = section => { app.querySelectorAll('.page, .opening').forEach(e => e.remove()); app.append(section); };

// Installing. Chrome lets a page open its own install window. iPhones do not, so there the steps are shown.

let installer = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer = e; });
addEventListener('appinstalled', () => { installer = null; ask('Installed', 'Open PA GeoLens from your Home Screen or app list from now on.', ['OK']); });
const agent = navigator.userAgent;
/** Browsers inside other apps, such as Messenger, cannot install anything. */
const insideApp = /FBAN|FBAV|FB_IAB|Messenger|Instagram|Line\/|GSA\/|TikTok|Viber|; wv\)/.test(agent) || isApple && !/Safari\//.test(agent);

function installSteps() {
  const steps = (...list) => h('ol.steps', null, list.map(s => h('li', null, s)));
  if (insideApp) {
    const address = location.origin + location.pathname;
    return [h('p', null, `This page is open inside another app, which cannot install it. Open it in ${isApple ? 'Safari' : 'Chrome'} first.`),
      steps('Tap Copy address below.', `Open ${isApple ? 'Safari' : 'Chrome'} and paste it in the address bar.`, 'Tap Install app there.'), h('div.note', { style: 'overflow-wrap:anywhere;user-select:all;-webkit-user-select:all' }, address),
      main('Copy address', () => navigator.clipboard.writeText(address).then(() => toast('Address copied'), () => toast('Press and hold the address to copy it.')))];
  }
  if (isApple) return [
    /CriOS|FxiOS|EdgiOS/.test(agent) ? steps(['Tap ', icon('share'), ' Share beside the address.'], ['Scroll down and tap ', icon('add'), ' Add to Home Screen. If it is missing, open this address in Safari.'], 'Tap Add.')
      : steps(['Tap ', icon('share'), ' Share in Safari. On newer iPhones, tap ••• first.'], ['Scroll down and tap ', icon('add'), ' Add to Home Screen. If you do not see it, tap View More or More.'], 'If you see Open as Web App, keep it on. Then tap Add.'),
    h('p', null, 'Open PA GeoLens from the new icon while you still have internet. After that it works offline.')];
  return [steps('Open the browser menu, ⋮ or •••.', 'Tap Install app or Add to Home screen.', 'Open PA GeoLens from the new icon while you still have internet.'), small('To install it on an iPhone, open this address in Safari on the iPhone.')];
}
async function install(then) {
  if (!installer) { then(); return; }
  const e = installer;
  installer = null; // Each offer works once.
  e.prompt();
  if ((await e.userChoice).outcome !== 'accepted') toast('Not installed');
}

function installPage() {
  const guide = () => only(page('Install app', installPage, [installSteps(), h('br'), browserButton()]));
  const browserButton = () => second('Use it in the browser', () => ask('Use it in the browser?', `Photos taken in the browser do not move to the installed app${isApple ? ', and Safari may delete them after a week' : ''}.`, ['Cancel'], ['Continue', begin]));
  only(h('section.page', null, h('div.opening', { style: 'padding:24px;text-align:center' }, h('img', { src: 'img/logo.svg', alt: '' }), h('p', null, 'PA GeoLens'), small('Geotag camera for protected areas. Works offline once installed.'),
    h('div', { style: 'width:min(290px,80vw);font-size:17px;font-weight:400' }, main('Install app', () => install(guide)), browserButton()))));
}

function setupPage() {
  const v = { area: '', prefix: '', name: '', title: '', typed: false };
  const loaded = store.area();
  if (loaded) Object.assign(v, { area: loaded.name, prefix: loaded.prefix, typed: true });
  const hint = h('small'), tell = () => { hint.textContent = `Photos will be numbered ${v.prefix || 'PA'}-0001, 0002 and so on`; button.disabled = !(v.area.trim() && v.name.trim()); };
  const prefix = field('Photo number prefix', v.prefix, (p, e) => { e.value = v.prefix = core.tidyPrefix(p); v.typed = true; tell(); }, { max: 10, hint, autocapitalize: 'characters' });
  const button = main('Continue', async () => {
    try {
      const old = state.areas.find(a => a.name.toLowerCase() === v.area.trim().toLowerCase());
      state.areaId = store.saveArea(old?.id, v.area, v.prefix);
      state.userId = store.saveUser(null, { name: v.name, title: v.title, pin: null });
      state.setupDone = true;
      await store.save();
      await loadStampImages();
      navigator.storage?.persist?.();
      start();
    } catch (e) { fail('Not saved')(e); }
  });
  tell();
  only(page('Set up', null, [
    field('Protected area', v.area, a => { v.area = a; if (!v.typed) prefix.querySelector('input').value = v.prefix = core.prefixFor(a); tell(); }), prefix, field('Your name', v.name, n => { v.name = n; tell(); }, { max: 60 }), field('Position title (optional)', v.title, t => { v.title = t; }, { max: 60 }),
    small('You can add your office logos later in Settings.'), button, second('Load a setup file', () => loadSetup(setupPage)),
  ]));
}

/** iPhones ask for motion access only after a tap, and again each time the app opens. */
function start() {
  const user = store.user();
  if (user?.pin && unlocked !== user.id) {
    only(pinPage(user, null, start, `${user.name} was the last user of this phone.`, second('Someone else is using it', () => { state.userId = null; saved(); loadStampImages(); start(); })));
    return;
  }
  if (needsMotionPermission() && !motion) {
    only(h('section.page', null, h('div.opening', null, h('img', { src: 'img/logo.svg', alt: '' }), h('p', null, 'PA GeoLens'), h('button.button', { style: 'width:250px', onclick: () => startMotion().then(ok => { motion = ok; openCamera(); }) }, 'Open camera'), small('Choose Allow for motion, camera and location.'))));
    return;
  }
  if (!motion) startMotion().then(ok => { motion = ok; });
  openCamera();
}

function openCamera() {
  buildCamera();
  startGps();
  startCamera();
  awake();
  setInterval(tick, 250);
  tick();
}

let lock = null;
/** Keeps the screen on while the camera is showing. */
async function awake() { try { lock = await navigator.wakeLock?.request('screen'); } catch { lock = null; } }

document.addEventListener('visibilitychange', () => {
  if (!cam.box) return;
  if (document.hidden) { clearInterval(cam.timer); cam.countdown = 0; return; }
  startGps(); awake();
  const t = cam.stream?.getVideoTracks()[0];
  if (!t || t.readyState === 'ended' || t.muted) startCamera(); else cam.video.play().catch(() => {});
  tick();
});
addEventListener('resize', tick);
addEventListener('unhandledrejection', e => { console.error(e.reason); });

function begin() { state.setupDone ? start() : setupPage(); }

let update = null; // A newer version, waiting for the user to accept it
async function offline() {
  if (!('serviceWorker' in navigator)) return;
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) location.reload(); });
  await register(had);
}
async function register(had) {
  const reg = await navigator.serviceWorker.register('sw.js');
  const ready = () => { if (reg.waiting && navigator.serviceWorker.controller) { update = reg.waiting; if (cam.box) toast('A new version is ready in Settings.', true); } };
  const follow = worker => worker?.addEventListener('statechange', () => {
    ready();
    // In a browser tab it would mislead: the installed iPhone app keeps its own copy.
    if (worker.state === 'activated' && !had && (installed || state.setupDone)) toast('Ready to work offline', true);
    if (worker.state === 'redundant' && !reg.active) setTimeout(() => register(had).catch(e => console.error(e)), 10000);
  });
  ready();
  const first = reg.installing;
  follow(first);
  reg.addEventListener('updatefound', () => { if (reg.installing !== first) follow(reg.installing); });
}
const worksOffline = async () => !!(await navigator.serviceWorker?.getRegistration())?.active;

(async () => {
  try {
    if (history.state) history.replaceState(null, '');
    await Promise.all([store.open(), loadFonts()]);
    setTheme();
    matchMedia('(prefers-color-scheme: light)').addEventListener('change', setTheme);
    await loadStampImages();
    await loadGround();
    if (!installed && !state.setupDone) installPage(); else begin();
  } catch (e) {
    console.error(e);
    app.replaceChildren(h('section.page', null, h('div.opening', null, h('p', null, 'PA GeoLens could not open'), small(`${e.message || e}. If you use Private Browsing, open it in a normal window.`))));
  }
  offline().catch(e => console.error(e));
})();
