// Draws the shared layout. The live preview and the saved photo both go through here, so they match.
import * as core from './core.js';

const FAMILY = { SANS: 'Roboto', CONDENSED: 'Roboto Condensed', SERIF: 'Noto Serif', MONO: 'Roboto Mono' };
const fontOf = (face, bold, italic, px) => `${italic ? 'italic ' : ''}${bold ? 700 : 400} ${px}px "${FAMILY[face]}", sans-serif`;
export const loadFonts = () => Promise.all(Object.keys(FAMILY).flatMap(f => [true, false].map(b => document.fonts.load(fontOf(f, b, false, 20), 'Añ'))));

export const css = (rgb, alpha = 1) => `rgba(${rgb >> 16 & 255},${rgb >> 8 & 255},${rgb & 255},${alpha})`;
function luminance(rgb) {
  const [r, g, b] = [16, 8, 0].map(s => { const v = (rgb >> s & 255) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const ruler = document.createElement('canvas').getContext('2d');
const measure = (text, face, bold, italic, px) => { ruler.font = fontOf(face, bold, italic, px); return ruler.measureText(text).width; };

export function drawStamp(ctx, w, h, settingsJson, data, logos, signature) {
  const full = { ...data, logoAspects: logos.map(l => l.width / l.height), signatureAspect: signature ? signature.width / signature.height : null };
  let strip = null; // Where the strip runs, from top to bottom
  for (const op of core.stampOps(w, h, settingsJson, full, measure)) {
    if (op.type === 'box' && Math.abs(op.w - w) < 0.5) strip = [Math.min(op.y, strip?.[0] ?? op.y), Math.max(op.y + op.h, strip?.[1] ?? 0)];
    ctx.save();
    if (op.type === 'box') {
      ctx.fillStyle = css(op.color, op.alpha);
      if (op.radius) rounded(ctx, op.x, op.y, op.w, op.h, op.radius); else { ctx.beginPath(); ctx.rect(op.x, op.y, op.w, op.h); }
      ctx.fill();
    } else if (op.type === 'text') {
      ctx.font = fontOf(op.face, op.bold, op.italic, op.px);
      ctx.fillStyle = css(op.color, op.alpha);
      if (op.shadow) {
        ctx.shadowColor = css(luminance(op.color) > 0.3 ? 0 : 0xffffff, op.alpha);
        ctx.shadowBlur = op.px * 0.2;
        ctx.shadowOffsetY = op.px * 0.04;
      }
      ctx.fillText(op.text, op.x, op.y);
    } else if (op.type === 'logo') {
      const r = op.shape === 'CIRCLE' ? Math.min(op.w, op.h) / 2 : op.shape === 'ROUNDED' ? Math.min(op.w, op.h) * 0.16 : 0;
      if (r) { rounded(ctx, op.x, op.y, op.w, op.h, r); ctx.clip(); }
      ctx.globalAlpha = op.alpha;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(logos[op.index], op.x, op.y, op.w, op.h);
    } else if (op.type === 'signature') {
      ctx.globalAlpha = op.alpha;
      ctx.drawImage(tinted(signature, op.color), op.x, op.y, op.w, op.h);
    } else compass(ctx, op);
    ctx.restore();
  }
  return strip;
}

function rounded(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

let tint = {};
function tinted(image, color) {
  if (tint.image === image && tint.color === color) return tint.canvas;
  const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
  const c = canvas.getContext('2d');
  c.drawImage(image, 0, 0);
  c.globalCompositeOperation = 'source-in';
  c.fillStyle = css(color);
  c.fillRect(0, 0, canvas.width, canvas.height);
  tint = { image, color, canvas };
  return canvas;
}

/** Design units: a 100 by 100 square, with the camera direction at the top. */
function compass(ctx, op) {
  ctx.translate(op.x, op.y);
  ctx.scale(op.size / 100, op.size / 100);
  const dial = op.design === 'DIAL';
  const triangle = (tip, base, half, color) => {
    ctx.fillStyle = css(color, op.alpha);
    ctx.beginPath(); ctx.moveTo(50, tip); ctx.lineTo(50 + half, base); ctx.lineTo(50 - half, base); ctx.closePath(); ctx.fill();
  };
  if (dial) {
    ctx.strokeStyle = css(0xffffff, op.alpha);
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(50, 50, 48, 0, 7); ctx.stroke();
    ctx.fillStyle = css(0xffc83d, op.alpha);
    ctx.beginPath(); ctx.moveTo(50, 0); ctx.lineTo(56, 9); ctx.lineTo(44, 9); ctx.closePath(); ctx.fill();
  }
  const turn = d => { ctx.translate(50, 50); ctx.rotate(d * Math.PI / 180); ctx.translate(-50, -50); };
  turn(-op.degrees);
  triangle(dial ? 24 : 6, 50, dial ? 7 : 14, 0xff6b57);
  triangle(dial ? 76 : 94, 50, dial ? 7 : 14, 0xffffff);
  if (dial) for (const name of ['N', 'E', 'S', 'W']) {
    ctx.fillStyle = css(0xffffff, op.alpha);
    ctx.font = fontOf('SANS', true, false, 13);
    ctx.textAlign = 'center';
    ctx.fillText(name, 50, 19);
    turn(90);
  }
}
