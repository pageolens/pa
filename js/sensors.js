import { declination } from './north.js';

export const gps = { fix: null, error: null, watch: null };
export const pose = { back: null, front: null, roll: 0, turn: 0, seen: false };
const DEG = Math.PI / 180;
const wrap = a => ((a % 360) + 360) % 360;
const between = (a, b) => wrap(b - a + 180) - 180;

// iPhones report height above sea level; other browsers report height above the WGS 84 ellipsoid.
export const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function startGps() {
  if (!navigator.geolocation) { gps.error = 'off'; return; }
  if (gps.watch != null) navigator.geolocation.clearWatch(gps.watch);
  gps.watch = navigator.geolocation.watchPosition(onFix, onFixError, HOW);
}
const HOW = { enableHighAccuracy: true, maximumAge: 0 };
let asked = 0;
/** A phone that is standing still may stop reporting, so ask again before the position looks old. */
export function refreshGps() {
  if (!gps.fix || ageOf(gps.fix) < 10 || performance.now() - asked < 10000) return;
  asked = performance.now();
  navigator.geolocation.getCurrentPosition(onFix, () => {}, { ...HOW, timeout: 9000 });
}
function onFix(p) {
  const c = p.coords;
  gps.error = null;
  // Age runs on the steady clock, so changing the phone's time cannot make an old position look new.
  const already = Math.max(0, Date.now() - p.timestamp);
  gps.fix = {
    lat: c.latitude, lon: c.longitude, accuracy: c.accuracy ?? null, altitude: c.altitude ?? null, msl: isApple,
    time: p.timestamp, at: performance.now() - already,
  };
}
function onFixError(e) { gps.error = e.code === 1 ? 'denied' : e.code === 2 ? 'none' : gps.error; }
export const ageOf = fix => fix ? Math.floor(Math.max(0, performance.now() - fix.at) / 1000) : null;

export const needsMotionPermission = () => typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function';

/** iPhones allow this only straight after a tap. */
export async function startMotion() {
  try { if (needsMotionPermission() && await DeviceOrientationEvent.requestPermission() !== 'granted') return false; } catch { return false; }
  addEventListener('deviceorientation', onTurn);
  if ('ondeviceorientationabsolute' in window) addEventListener('deviceorientationabsolute', onTurn);
  return true;
}

let offset = null; // From the phone's free-running angle to magnetic north.

export function onTurn(e) {
  if (e.beta == null || e.gamma == null) return;
  const [a, b, g] = [(e.alpha || 0) * DEG, e.beta * DEG, e.gamma * DEG];
  const [sa, ca, sb, cb, sg, cg] = [Math.sin(a), Math.cos(a), Math.sin(b), Math.cos(b), Math.sin(g), Math.cos(g)];
  // Gravity in the phone's own axes tells how it is held, even when the screen rotation is locked.
  const down = [cb * sg, -sb];
  if (Math.hypot(...down) > 0.35) {
    const held = Math.atan2(-down[0], -down[1]) / DEG;
    const roll = between(0, held - (screen.orientation?.angle ?? window.orientation ?? 0));
    pose.roll = roll;
    // Switch only when clearly past the diagonal, so the stamp does not flicker.
    if (Math.abs(between(pose.turn, roll)) > 55) pose.turn = wrap(Math.round(roll / 90) * 90);
  }
  // Where the top edge and the back camera point, as east and north.
  const top = [-cb * sa, cb * ca];
  const back = [-(ca * sg + cg * sa * sb), -(sa * sg - ca * cg * sb)];
  const az = v => wrap(Math.atan2(v[0], v[1]) / DEG);
  if (typeof e.webkitCompassHeading === 'number' && !(e.webkitCompassAccuracy < 0)) {
    // The iPhone's heading follows the top edge, which means little once the phone stands upright.
    const flat = Math.hypot(...top) > 0.4 && cb > 0 && cg > 0;
    if (flat || offset == null) {
      const from = flat || Math.hypot(...back) < 0.35 ? top : back;
      const now = between(az(from), e.webkitCompassHeading);
      offset = offset == null ? now : offset + 0.15 * between(offset, now);
    }
  } else if (e.type === 'deviceorientationabsolute' || e.absolute === true) offset = 0;
  if (offset == null) return;
  pose.seen = true;
  if (Math.hypot(...back) > 0.17) {
    pose.back = wrap(az(back) + offset);
    pose.front = wrap(pose.back + 180);
  } else pose.back = pose.front = null; // Pointing straight up or down has no direction.
}

export function heading(front, fix, wantTrue) {
  const m = front ? pose.front : pose.back;
  if (m == null) return null;
  if (!wantTrue || !fix) return { degrees: m, isTrue: false };
  return { degrees: wrap(m + declination(fix.lat, fix.lon, new Date())), isTrue: true };
}
