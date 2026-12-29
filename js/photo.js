// Finished pictures and export files, all made on the phone.
import * as core from './core.js';
import { drawStamp } from './stamp.js';
import { getFile } from './store.js';

const MAX_PIXELS = 16_700_000; // The largest canvas an iPhone allows.
const canvasOf = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.round(w), height: Math.round(h) });
/** iPhones free canvas memory late unless it is emptied by hand. */
const release = c => { c.width = c.height = 0; };
/** Chrome's toBlob waits for an idle moment, which can take seconds beside a live camera, so there the picture is made at once. */
const encode = (canvas, type, quality) => new Promise((ok, no) => {
  const done = b => b?.size ? ok(b) : no(new Error('the picture could not be made'));
  if (!('requestIdleCallback' in window)) { canvas.toBlob(done, type, quality); return; }
  done(new Blob([Uint8Array.from(atob(canvas.toDataURL(type, quality).split(',')[1] || ''), c => c.charCodeAt(0))], { type }));
});
export const toJpeg = (canvas, quality) => encode(canvas, 'image/jpeg', quality);
const toPng = canvas => encode(canvas, 'image/png');

export async function decode(blob) {
  const img = new Image();
  const url = URL.createObjectURL(blob);
  try { img.src = url; await img.decode(); } catch { throw new Error('choose a JPG or PNG picture'); } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  return img;
}
function fitted(img, shortSide) {
  const [w, h] = [img.naturalWidth || img.width, img.naturalHeight || img.height];
  const k = Math.min(1, shortSide / Math.min(w, h));
  const c = canvasOf(Math.max(1, w * k), Math.max(1, h * k));
  const x = c.getContext('2d');
  x.imageSmoothingQuality = 'high';
  x.drawImage(img, 0, 0, c.width, c.height);
  return c;
}
export async function shrinkJpeg(blob, shortSide, quality) {
  const c = fitted(await decode(blob), shortSide);
  const out = { blob: await toJpeg(c, quality), w: c.width, h: c.height };
  release(c);
  return out;
}
export const readLogo = async file => toPng(fitted(await decode(file), 512));

/** Turns a photo of a signature on light paper into ink on a transparent background, trimmed to its edges. */
export async function readSignature(file) {
  const c = fitted(await decode(file), 600);
  const x = c.getContext('2d');
  const image = x.getImageData(0, 0, c.width, c.height);
  const px = image.data;
  let clear = 0;
  for (let i = 3; i < px.length; i += 4) if (px[i] < 128) clear++;
  if (clear < px.length / 40) {
    const light = i => (px[i] * 299 + px[i + 1] * 587 + px[i + 2] * 114) / 1000 | 0;
    const count = new Array(256).fill(0);
    for (let i = 0; i < px.length; i += 4) count[light(i)]++;
    // The paper is the most common brightness; ink is whatever is clearly darker.
    const paper = count.indexOf(Math.max(...count));
    for (let i = 0; i < px.length; i += 4) {
      const a = Math.min(1, Math.max(0, (paper * 0.78 - light(i)) / Math.max(1, paper * 0.33)));
      px[i] = px[i + 1] = px[i + 2] = 0; px[i + 3] = a * 255;
    }
    x.putImageData(image, 0, 0);
  }
  return trimmed(c);
}
export async function trimmed(c) {
  const { data, width: w, height: h } = c.getContext('2d').getImageData(0, 0, c.width, c.height);
  let [l, t, r, b] = [w, h, -1, -1];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 60) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
  if (r - l < 4 || b < t) return null;
  const out = canvasOf(r - l + 1, b - t + 1);
  out.getContext('2d').drawImage(c, -l, -t);
  return toPng(out);
}

/** Largest centred area with the wanted width over height, or everything when there is none. */
export function cropSize(w, h, shape) {
  if (!shape || Math.abs(w / h - shape) / shape < 0.01) return [w, h];
  return w / h > shape ? [h * shape, h] : [w, w / shape];
}

/**
 * Copies the picture at once, so what is saved is the moment the button was pressed.
 * [turn] is how far the phone is held from upright, in quarter turns counted against the clock.
 */
export function grab(source, w, h, { shape = null, zoom = 1, turn = 0, front = false, mirror = false }) {
  let [cw, ch] = cropSize(w, h, shape);
  cw /= zoom; ch /= zoom;
  const k = Math.min(1, Math.sqrt(MAX_PIXELS / (cw * ch)));
  const side = turn % 180 !== 0;
  const c = canvasOf((side ? ch : cw) * k, (side ? cw : ch) * k);
  const x = c.getContext('2d');
  x.translate(c.width / 2, c.height / 2);
  if (mirror) x.scale(-1, 1);
  x.rotate((front ? turn : -turn) * Math.PI / 180);
  x.drawImage(source, (w - cw) / 2, (h - ch) / 2, cw, ch, -cw * k / 2, -ch * k / 2, cw * k, ch * k);
  x.setTransform(1, 0, 0, 1, 0, 0); // The stamp is drawn on this canvas next.
  return c;
}

/** If the stamp fails the picture is still kept, with its location inside the file. */
export async function finish(canvas, shot, { quality, keepClean, settingsJson, logos, signature }) {
  const tag = async blob => addExif(blob, shot, canvas.width, canvas.height);
  let clean = keepClean ? await tag(await toJpeg(canvas, quality)) : null;
  let hasStamp = true;
  try { drawStamp(canvas.getContext('2d'), canvas.width, canvas.height, settingsJson, shot, logos, signature); } catch (e) { console.error(e); hasStamp = false; }
  const stamped = await tag(await toJpeg(canvas, quality));
  if (!hasStamp) clean = null;
  const small = fitted(canvas, 220);
  const thumb = await toJpeg(small, 0.8);
  release(small); release(canvas);
  return { stamped, clean, thumb, hasStamp };
}

// Location data inside the JPEG file (EXIF)

const utf8 = s => new TextEncoder().encode(s);
const ascii = s => ({ type: 2, bytes: new Uint8Array([...utf8(s), 0]) });
const short = n => ({ type: 3, bytes: new Uint8Array([n & 255, n >> 8]) });
const long = n => ({ type: 4, bytes: new Uint8Array(new Uint32Array([n]).buffer) });
const raw = (type, ...b) => ({ type, bytes: new Uint8Array(b) });
const rational = (...pairs) => ({ type: 5, bytes: new Uint8Array(new Uint32Array(pairs.map(Math.round)).buffer) });
const UNIT = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1 };
const degrees = v => {
  const units = Math.round(Math.abs(v) * 3600 * 1e5);
  return rational(Math.floor(units / 3600e5), 1, Math.floor(units / 60e5) % 60, 1, units % 60e5, 1e5);
};

function ifd(tags, start) {
  const list = Object.entries(tags).filter(t => t[1]).map(([k, v]) => [+k, v]).sort((a, b) => a[0] - b[0]);
  let at = start + 2 + list.length * 12 + 4;
  const extra = [];
  const head = new DataView(new ArrayBuffer(at - start));
  head.setUint16(0, list.length, true);
  list.forEach(([tag, { type, bytes }], i) => {
    const o = 2 + i * 12;
    head.setUint16(o, tag, true); head.setUint16(o + 2, type, true); head.setUint32(o + 4, bytes.length / UNIT[type], true);
    if (bytes.length <= 4) bytes.forEach((b, j) => head.setUint8(o + 8 + j, b));
    else {
      head.setUint32(o + 8, at, true);
      const padded = new Uint8Array(bytes.length + bytes.length % 2);
      padded.set(bytes); extra.push(padded); at += padded.length;
    }
  });
  return { parts: [new Uint8Array(head.buffer), ...extra], end: at };
}

const pad = (n, l = 2) => String(n).padStart(l, '0');
export function exif(shot, w, h) {
  const t = shot.time;
  const local = `${t.year}:${pad(t.month)}:${pad(t.day)} ${pad(t.hour)}:${pad(t.minute)}:${pad(t.second)}`;
  const offset = shot.takenAt.slice(-6);
  const about = [shot.number, shot.area, shot.site, shot.category, shot.note].filter(s => s.trim()).join(' - ');
  const main = {
    270: about ? ascii(about) : null, 274: short(1), 305: ascii('PA GeoLens'), 306: ascii(local), 315: shot.user ? ascii(shot.user) : null, 34665: long(0), 34853: long(0),
  };
  const photo = {
    36864: raw(7, 48, 50, 51, 50), 36867: ascii(local), 36868: ascii(local), 36880: ascii(offset), 36881: ascii(offset), 36882: ascii(offset),
    40961: short(1), 40962: long(w), 40963: long(h),
  };
  const place = { 0: raw(1, 2, 3, 0, 0) };
  const f = shot.fix;
  if (f) {
    const u = new Date(f.time);
    Object.assign(place, {
      1: ascii(f.lat < 0 ? 'S' : 'N'), 2: degrees(f.lat), 3: ascii(f.lon < 0 ? 'W' : 'E'), 4: degrees(f.lon),
      5: f.altitude != null ? raw(1, f.altitude < 0 ? 1 : 0) : null, 6: f.altitude != null ? rational(Math.abs(f.altitude) * 100, 100) : null,
      7: rational(u.getUTCHours(), 1, u.getUTCMinutes(), 1, u.getUTCSeconds(), 1), 18: ascii('WGS-84'),
      29: ascii(`${u.getUTCFullYear()}:${pad(u.getUTCMonth() + 1)}:${pad(u.getUTCDate())}`), 31: f.accuracy != null ? rational(f.accuracy * 100, 100) : null,
    });
  }
  if (shot.heading) Object.assign(place, { 16: ascii(shot.heading.isTrue ? 'T' : 'M'), 17: rational(shot.heading.degrees * 100, 100) });
  // Sizes do not depend on the two pointers, so the first pass only finds where each part starts.
  const at = [ifd(main, 8).end];
  at.push(ifd(photo, at[0]).end);
  main[34665] = long(at[0]); main[34853] = long(at[1]);
  const body = [raw(1, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x49, 0x49, 42, 0, 8, 0, 0, 0).bytes, ...ifd(main, 8).parts, ...ifd(photo, at[0]).parts, ...ifd(place, at[1]).parts];
  const size = body.reduce((n, p) => n + p.length, 2);
  return [new Uint8Array([0xff, 0xe1, size >> 8, size & 255]), ...body];
}
async function addExif(blob, shot, w, h) {
  const plain = core.withoutMetadata(new Int8Array(await blob.arrayBuffer()));
  if (!plain) return blob;
  return new Blob([plain.subarray(0, 2), ...exif(shot, w, h), plain.subarray(2)], { type: 'image/jpeg' });
}

// Exports

export const FORMATS = {
  PDF: ['PDF report', 'Photos with details, ready to print', 'pdf', 'application/pdf'],
  CSV: ['Excel table (CSV)', 'One row per photo, all coordinates', 'csv', 'text/csv'],
  KMZ: ['Google Earth (KMZ)', 'Photos as points on a map', 'kmz', 'application/vnd.google-earth.kmz'],
  ZIP: ['Photos only (ZIP)', 'Full-size pictures', 'zip', 'application/zip'],
};

const table = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
function crc(bytes) { let c = -1; for (let i = 0; i < bytes.length; i++) c = table[(c ^ bytes[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; }

/** Pictures do not compress further, so entries are only stored. */
export function zipper() {
  const parts = [], index = [], used = new Set();
  let at = 0;
  const d = new Date();
  const time = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, date = d.getFullYear() - 1980 << 9 | d.getMonth() + 1 << 5 | d.getDate();
  const add = async (name, blob) => {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const [stem, ext] = [name.replace(/\.[^.]+$/, ''), name.match(/\.[^.]+$/)?.[0] || ''];
    for (let n = 2; used.has(name); n++) name = `${stem}-${n}${ext}`;
    used.add(name);
    const label = utf8(name);
    const common = new DataView(new ArrayBuffer(26));
    [[0, 20], [2, 0x800], [4, 0], [6, time], [8, date]].forEach(([o, v]) => common.setUint16(o, v, true));
    common.setUint32(10, crc(bytes), true); common.setUint32(14, bytes.length, true); common.setUint32(18, bytes.length, true); common.setUint16(22, label.length, true);
    parts.push(new Uint8Array([80, 75, 3, 4]), common.buffer, label, blob);
    const tail = new DataView(new ArrayBuffer(14));
    tail.setUint32(10, at, true);
    index.push(new Uint8Array([80, 75, 1, 2, 20, 0]), common.buffer, tail.buffer, label);
    at += 30 + label.length + bytes.length;
  };
  const close = type => {
    const size = index.reduce((n, p) => n + p.byteLength, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, used.size, true); end.setUint16(10, used.size, true); end.setUint32(12, size, true); end.setUint32(16, at, true);
    return new Blob([...parts, ...index, end.buffer], { type });
  };
  return { add, close };
}

/** Returns the file, how many pictures were withheld, and how many were missing. */
export async function makeExport(photos, format, pictures, hide, onStep = () => {}) {
  const [, , ext, mime] = FORMATS[format];
  const list = [...photos].sort((a, b) => a.id - b.id); // Oldest first reads naturally in a report.
  const counts = { withheld: 0, missing: 0 };
  let blob;
  if (format === 'CSV') blob = new Blob([core.csv(list, hide)], { type: mime });
  else if (format === 'PDF') blob = await makePdf(list, hide, counts, onStep);
  else {
    const zip = zipper();
    if (format === 'KMZ') {
      const images = {};
      for (const [i, p] of list.entries()) {
        onStep(i, list.length);
        if (p.latitude == null) { counts.withheld++; continue; }
        const f = await getFile(p.id + ':stamped');
        if (f) images[p.id] = (await shrinkJpeg(f, 700, 0.82)).blob; else counts.missing++;
      }
      // Google Earth opens the first .kml entry.
      await zip.add('doc.kml', new Blob([core.kml(list, id => images[id] ? `files/${id}.jpg` : null)]));
      for (const id in images) await zip.add(`files/${id}.jpg`, images[id]);
    } else for (const [i, p] of list.entries()) {
      onStep(i, list.length);
      const base = p.fileName.replace(/\.jpg$/, '');
      if (hide) {
        // The visible stamp shows the coordinates, so only a clean copy is safe.
        const f = await getFile(p.id + ':clean');
        const bare = f && core.withoutMetadata(new Int8Array(await f.arrayBuffer()));
        if (bare) await zip.add(base + '.jpg', new Blob([bare])); else counts.withheld++;
        continue;
      }
      for (const kind of ['stamped', 'clean']) if (pictures === 'BOTH' || pictures.toLowerCase() === kind) {
        const f = await getFile(p.id + ':' + kind);
        if (f) await zip.add(base + (kind === 'clean' ? '_clean.jpg' : '.jpg'), f); else counts.missing++;
      }
    }
    blob = zip.close(mime);
  }
  const d = new Date();
  const name = `PAGeoLens-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.${ext}`;
  return { file: new File([blob], name, { type: mime }), ...counts };
}

// A4 at 72 points per inch, two photos to a page.
const [PAGE_W, PAGE_H] = [595, 842];
const EXTRA = '€\x81‚ƒ„…†‡ˆ‰Š‹Œ\x8dŽ\x8f\x90‘’“”•–—˜™š›œ\x9džŸ'; // Windows-1252, 0x80 to 0x9F
const pdfByte = ch => { const c = ch.charCodeAt(0); return c >= 32 && c < 127 || c >= 160 && c < 256 ? c : EXTRA.includes(ch) ? 128 + EXTRA.indexOf(ch) : 0; };
const ruler = document.createElement('canvas').getContext('2d');

async function makePdf(photos, hide, counts, onStep) {
  const parts = [], offsets = [];
  let at = 0;
  const put = p => { if (typeof p === 'string') p = Uint8Array.from(p, c => c.charCodeAt(0)); parts.push(p); at += p.size ?? p.length; };
  const object = (n, head, stream) => {
    offsets[n] = at;
    put(`${n} 0 obj\n${head}\n`);
    if (stream) { put('stream\n'); put(stream); put('\nendstream\n'); }
    put('endobj\n');
  };
  put('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
  let next = 5;
  const pages = [];
  const total = Math.ceil(photos.length / 2);
  const image = (jpeg, w, h) => { object(next, `<</Type/XObject/Subtype/Image/Width ${w}/Height ${h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpeg.size}>>`, jpeg); return next++; };
  for (let page = 0; page < total; page++) {
    let ops = '';
    const used = [];
    const show = (id, x, y, w, h) => { used.push(id); ops += `q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${(PAGE_H - y - h).toFixed(2)} cm /I${id} Do Q\n`; };
    const text = async (s, x, base, size, bold, gray) => {
      if ([...s].every(c => pdfByte(c))) {
        const body = [...s].map(c => { const b = String.fromCharCode(pdfByte(c)); return '()\\'.includes(b) ? '\\' + b : b; }).join('');
        ops += `BT /F${bold ? 2 : 1} ${size} Tf ${gray} g ${x.toFixed(2)} ${(PAGE_H - base).toFixed(2)} Td (${body}) Tj ET\n`;
        return;
      }
      // Letters outside the built-in PDF fonts are drawn as a small picture, so nothing is lost.
      ruler.font = `${bold ? 700 : 400} ${size}px Helvetica, Arial, sans-serif`;
      const w = Math.ceil(ruler.measureText(s).width) + 2, h = size * 1.5;
      const c = canvasOf(w * 4, h * 4), g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      g.scale(4, 4); g.font = ruler.font; g.fillStyle = `rgb(${gray * 255},${gray * 255},${gray * 255})`; g.fillText(s, 0, size * 1.1);
      show(image(await toJpeg(c, 0.95), c.width, c.height), x, base - size * 1.1, w, h);
    };
    const lines = (s, size, bold, width, max) => {
      ruler.font = `${bold ? 700 : 400} ${size}px Helvetica, Arial, sans-serif`;
      const fits = t => ruler.measureText(t).width <= width;
      const out = [''];
      for (const word of s.split(/\s+/).filter(Boolean)) {
        const joined = out.at(-1) ? out.at(-1) + ' ' + word : word;
        if (fits(joined)) out[out.length - 1] = joined;
        else if (out.length === max) { out[out.length - 1] = joined; break; } else out.push(word);
      }
      return out.map(l => { if (fits(l)) return l; while (l && !fits(l + '…')) l = l.slice(0, -1); return l + '…'; });
    };
    const margin = 40, width = PAGE_W - 80, slot = (PAGE_H - 100) / 2, imageH = slot - 96;
    await text('PA GeoLens photo report', margin, 32, 9, false, 0.27);
    const label = `Page ${page + 1} of ${total}`;
    ruler.font = '9px Helvetica, Arial, sans-serif';
    await text(label, PAGE_W - margin - ruler.measureText(label).width, 32, 9, false, 0.27);
    for (const [i, p] of photos.slice(page * 2, page * 2 + 2).entries()) {
      onStep(page * 2 + i, photos.length);
      const top = 48 + i * (slot + 8);
      let y = top;
      const line = async (s, size, bold = false, gray = 0) => { if (s.trim()) for (const l of lines(s, size, bold, width, bold ? 1 : 2)) { await text(l, margin, y + size, size, bold, gray); y += size * 1.25; } };
      const f = hide && !p.hasClean ? null : await getFile(`${p.id}:${hide ? 'clean' : 'stamped'}`);
      if (f) {
        const s = await shrinkJpeg(f, 900, 0.85);
        const bare = core.withoutMetadata(new Int8Array(await s.blob.arrayBuffer()));
        const k = Math.min(width / s.w, imageH / s.h);
        show(image(bare ? new Blob([bare]) : s.blob, s.w, s.h), margin, top, s.w * k, s.h * k);
        y += s.h * k + 6;
      } else if (hide && !p.hasClean) { counts.withheld++; await line('Picture left out: its stamp shows the location.', 11, false, 0.5); }
      else { counts.missing++; await line('Picture was deleted.', 11, false, 0.5); }
      await line([p.number, p.area].filter(s => s.trim()).join('  '), 11, true);
      await line([p.takenAt.replace('T', ' '), p.category, p.site, [p.user, p.userTitle].filter(Boolean).join(', ')].filter(s => s.trim()).join('  |  '), 9);
      await line(p.note, 9);
      await line(core.areaLineOf(p, hide), 9);
      if (!hide) await line(p.latitude == null ? 'No GPS location' : ['WGS84', 'PRS92', 'LUZON1911'].map(d => {
        const c = core.coordinates(p.latitude, p.longitude, d, d === 'WGS84' ? 'DD' : 'GRID', 0);
        return `${c.label} ${c.value}`;
      }).join('  |  ') + (p.accuracyM != null ? `  |  ±${Math.round(p.accuracyM)} m` : ''), 9);
    }
    object(next, `<</Length ${ops.length}>>`, ops);
    object(next + 1, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${PAGE_W} ${PAGE_H}]/Contents ${next} 0 R/Resources<</Font<</F1 3 0 R/F2 4 0 R>>/XObject<<${used.map(n => `/I${n} ${n} 0 R`).join('')}>>>>>>`);
    pages.push(next + 1);
    next += 2;
  }
  object(1, '<</Type/Catalog/Pages 2 0 R>>');
  object(2, `<</Type/Pages/Count ${pages.length}/Kids[${pages.map(n => n + ' 0 R').join(' ')}]>>`);
  object(3, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>');
  object(4, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold/Encoding/WinAnsiEncoding>>');
  const start = at;
  put(`xref\n0 ${next}\n0000000000 65535 f \n`);
  for (let n = 1; n < next; n++) put(String(offsets[n]).padStart(10, '0') + ' 00000 n \n');
  put(`trailer\n<</Size ${next}/Root 1 0 R>>\nstartxref\n${start}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}
