// Everything stays in this phone's own browser storage. Nothing is ever sent anywhere.
import * as core from './core.js';

let db;
const ask = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const done = t => new Promise((ok, no) => { t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error || new Error('storage is full or blocked')); });

export const state = {
  settings: '', users: [], areas: [], userId: null, areaId: null, site: '', category: '', note: '', keepNote: false, setupDone: false, nextId: 1,
};
export let settings;
export let photos = [];

export async function open() {
  const r = indexedDB.open('pageolens', 1);
  r.onupgradeneeded = () => {
    r.result.createObjectStore('kv');
    r.result.createObjectStore('photos', { keyPath: 'id' });
    r.result.createObjectStore('files');
  };
  db = await ask(r);
  Object.assign(state, await ask(db.transaction('kv').objectStore('kv').get('state')));
  useSettings(state.settings || '');
  await loadPhotos();
}

function useSettings(json) { state.settings = core.saneSettings(json); settings = JSON.parse(state.settings); }

export function save() {
  const t = db.transaction('kv', 'readwrite');
  t.objectStore('kv').put({ ...state }, 'state');
  return done(t);
}
/** Call after changing [settings] in place. */
export function saveSettings() { useSettings(JSON.stringify(settings)); return save(); }
export function resetStamp() { settings.stamp = JSON.parse(core.saneSettings('')).stamp; return saveSettings(); }

export async function getFile(key) {
  const f = await ask(db.transaction('files').objectStore('files').get(key));
  return f ? new Blob([f.data], { type: f.type }) : null;
}
// Plain bytes: older iPhones lose picture objects kept in storage.
const pack = async b => ({ data: await b.arrayBuffer(), type: b.type });
export async function putFile(key, blob) {
  const f = blob && await pack(blob);
  const t = db.transaction('files', 'readwrite');
  if (f) t.objectStore('files').put(f, key); else t.objectStore('files').delete(key);
  return done(t);
}

// Logos. Every area uses the shared set until it gets its own.
const logoKey = (a, i) => (a?.ownLogos ? 'area' + a.id : '') + 'logo' + i;
/** The logos for the chosen area. */
export async function logos() {
  const a = area(), list = await Promise.all([0, 1, 2].map(i => getFile(logoKey(a, i))));
  return list.filter(Boolean);
}
export async function setLogos(list) {
  const a = area(), packed = await Promise.all(list.slice(0, 3).map(pack));
  const t = db.transaction('files', 'readwrite');
  for (let i = 0; i < 3; i++) packed[i] ? t.objectStore('files').put(packed[i], logoKey(a, i)) : t.objectStore('files').delete(logoKey(a, i));
  return done(t);
}
/** Starts the area's own set as a copy of the shared one, or removes it so that the shared one counts again. */
export async function setOwnLogos(own) {
  const a = area(), list = await logos();
  if (!a || !!a.ownLogos === own) return;
  if (!own) await setLogos([]);
  a.ownLogos = own;
  if (own) await setLogos(list);
  return save();
}
export async function deleteArea(id) {
  const t = db.transaction('files', 'readwrite');
  for (let i = 0; i < 3; i++) t.objectStore('files').delete(logoKey({ id, ownLogos: true }, i));
  t.objectStore('files').delete('boundary' + id);
  await done(t);
  state.areas = state.areas.filter(a => a.id !== id);
  return save();
}

// Boundaries

export async function boundaryText(id) { return await (await getFile('boundary' + id))?.text() || ''; }
/** Kept as a file, with a mark on the area so that lists need not look for it. */
export async function setBoundary(id, text) {
  await putFile('boundary' + id, text ? new Blob([text], { type: 'text/plain' }) : null);
  state.areas.find(a => a.id === id).boundary = !!text;
  return save();
}
/** Compares the photos of an area with its boundary. [all] also judges again those that were checked before. */
export function checkPhotos(name, check, all) {
  const t = db.transaction('photos', 'readwrite');
  photos = photos.map(p => {
    if (p.area !== name || p.latitude == null || p.areaWhere && !all) return p;
    const c = check(p.latitude, p.longitude, p.accuracyM), q = { ...p, areaWhere: c.where, areaMetres: c.metres };
    t.objectStore('photos').put(q);
    return q;
  });
  return done(t);
}

// People and places

export const user = () => state.users.find(u => u.id === state.userId);
export const area = () => state.areas.find(a => a.id === state.areaId);
export const numberOf = a => a ? a.prefix + '-' + String(a.next).padStart(4, '0') : '';
const byName = (a, b) => a.name.localeCompare(b.name);

export function saveUser(id, fields) {
  const u = state.users.find(x => x.id === id) || { id: state.nextId++ };
  Object.assign(u, fields, { name: fields.name.trim(), title: fields.title.trim() });
  if (!state.users.includes(u)) state.users.push(u);
  state.users.sort(byName);
  return u.id;
}
export async function deleteUser(id) {
  state.users = state.users.filter(u => u.id !== id);
  if (state.userId === id) state.userId = null;
  await save();
  await putFile('signature' + id, null);
}
export function saveArea(id, name, prefix) {
  const a = state.areas.find(x => x.id === id) || { id: state.nextId++, next: 1 };
  Object.assign(a, { name: name.trim(), prefix: core.tidyPrefix(prefix) || core.prefixFor(name) || 'PA' });
  if (!state.areas.includes(a)) state.areas.push(a);
  state.areas.sort(byName);
  return a.id;
}

// PINs: only a slow salted hash is kept. A short PIN still only deters casual misuse.

const b64 = bytes => btoa(String.fromCharCode(...bytes));
async function hash(pin, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 60000 }, key, 256));
}
export async function makePin(pin) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return b64(salt) + ':' + b64(await hash(pin, salt));
}
export async function pinMatches(pin, stored) {
  const [salt, expected] = stored.split(':');
  return b64(await hash(pin, Uint8Array.from(atob(salt), c => c.charCodeAt(0)))) === expected;
}

// Photos

async function loadPhotos() {
  photos = (await ask(db.transaction('photos').objectStore('photos').getAll())).sort((a, b) => b.id - a.id);
}
/** The record, its pictures and the next photo number are saved together or not at all. */
export async function addPhoto(record, files, areaId) {
  const id = (photos[0]?.id || 0) + 1;
  const packed = {};
  for (const k in files) if (files[k]) packed[k] = await pack(files[k]);
  const next = structuredClone(state);
  const a = next.areas.find(x => x.id === areaId);
  if (a) a.next++;
  if (!next.keepNote && next.note === record.note) next.note = '';
  const t = db.transaction(['photos', 'files', 'kv'], 'readwrite');
  const full = { ...record, id, hasClean: !!files.clean, kept: false };
  t.objectStore('photos').put(full);
  for (const k in packed) t.objectStore('files').put(packed[k], id + ':' + k);
  t.objectStore('kv').put(next, 'state');
  await done(t);
  const live = state.areas.find(x => x.id === areaId);
  if (live) live.next++;
  if (!state.keepNote && state.note === record.note) state.note = '';
  photos = [full, ...photos];
  return full;
}
export async function updatePhotos(ids, change) {
  const t = db.transaction('photos', 'readwrite');
  photos = photos.map(p => {
    if (!ids.includes(p.id)) return p;
    const q = { ...p, ...change };
    t.objectStore('photos').put(q);
    return q;
  });
  return done(t);
}
export async function deletePhotos(ids) {
  const t = db.transaction(['photos', 'files'], 'readwrite');
  for (const id of ids) {
    t.objectStore('photos').delete(id);
    for (const k of ['stamped', 'clean', 'thumb']) t.objectStore('files').delete(id + ':' + k);
  }
  await done(t);
  photos = photos.filter(p => !ids.includes(p.id));
}
