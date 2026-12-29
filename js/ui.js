// Small building blocks for every page.

export function h(tag, props, ...children) {
  const [name, ...classes] = tag.split('.');
  const e = document.createElement(name);
  if (classes.length) e.className = classes.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className += ' ' + v;
    else if (k in e && k !== 'list' && typeof v !== 'string') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...children.flat(9).filter(c => c != null && c !== false && c !== ''));
  return e;
}

const icons = {
  back: '<path d="M15 4 8 12l7 8"/>',
  flash: '<path d="M13 3 5 14h6l-1 7 8-11h-6z"/>',
  timer: '<circle cx="12" cy="14" r="7"/><path d="M12 14v-4M9 3h6"/>',
  grid: '<path d="M4 4h16v16H4zM9.3 4v16M14.7 4v16M4 9.3h16M4 14.7h16"/>',
  settings: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.5"/><circle cx="8" cy="17" r="2.5"/>',
  phone: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  details: '<path d="M20 12v9H3V4h9M8 16l1-4 9-9 3 3-9 9z"/>',
  flip: '<path d="M4 11a8 8 0 0 1 14-4l2 2M20 13a8 8 0 0 1-14 4l-2-2M20 4v5h-5M4 20v-5h5"/>',
  share: '<path d="M12 15V3M8 6.5 12 3l4 3.5M7 10H5v11h14V10h-2"/>',
  add: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/>',
};
export function icon(name) {
  const e = document.createElement('span');
  e.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
  return e.firstChild;
}

export const small = (text, cls = '') => h('p.small', { class: cls }, text);
export const section = text => h('h2', null, text);
export const nav = (title, value, onclick) => h('button.row', { onclick }, h('span', null, title), h('span.small', null, value || ''));
export const main = (text, onclick, enabled = true) => h('button.button', { onclick, disabled: !enabled }, text);
export const second = (text, onclick) => h('button.button.second', { onclick }, text);
export const link = (text, onclick, cls = 'start', label) => h('button.text', { onclick, class: cls, 'aria-label': label }, text);

export const toggle = (title, on, onchange, detail) => h('label.row', null, h('span', null, title, detail && h('br'), detail && h('small', null, detail)),
  h('input.switch', { type: 'checkbox', role: 'switch', checked: on, onchange: e => onchange(e.target.checked) }));

export function slider(title, value, min, max, onchange, unit = '%') {
  const shown = h('small', null, value + unit);
  const at = v => `--at:${(v - min) / (max - min) * 100}%`;
  return h('label.slide', null, h('span', null, title, shown),
    h('input', { type: 'range', min: '' + min, max: '' + max, value: '' + value, style: at(value), oninput: e => { shown.textContent = e.target.value + unit; e.target.style = at(e.target.value); onchange(+e.target.value); } }));
}

/** [options] is a list of [value, label] pairs. */
export const choice = (title, options, value, onchange) => h('div', { role: 'radiogroup', 'aria-label': title }, title && h('div', { style: 'margin-top:10px' }, title),
  h('div.choice', null, options.map(([v, label]) => h('button', { class: v === value ? 'on' : '', role: 'radio', 'aria-checked': '' + (v === value), onclick: () => onchange(v) }, label))));

export const pick = (title, options, value, onchange) => h('label.row', null, h('span', null, title),
  h('select', { onchange: e => onchange(options[e.target.selectedIndex][0]) }, options.map(([v, label]) => h('option', { selected: v === value }, label))));

export const chips = (options, value, onchange) => h('div.chips', null, options.map(o => h('button', { class: o === value ? 'on' : '', 'aria-pressed': '' + (o === value), onclick: () => onchange(o) }, o)));

export function field(title, value, oninput, { max = 120, lines = 1, hint, type = 'text', ...more } = {}) {
  const input = h(lines > 1 ? 'textarea' : 'input', { maxlength: '' + max, rows: lines > 1 ? '' + lines : null, type: lines > 1 ? null : type, autocomplete: 'off', ...more, oninput: e => oninput(e.target.value, e.target) });
  input.value = value;
  return h('label.field', null, h('span', null, title), input, hint);
}

const PLACES = ['TOP_LEFT', 'TOP', 'TOP_RIGHT', 'LEFT', 'CENTER', 'RIGHT', 'BOTTOM_LEFT', 'BOTTOM', 'BOTTOM_RIGHT'];
export const place = (value, stripAllowed, onchange) => h('div', null, h('div', { style: 'margin-top:12px' }, 'Position'),
  stripAllowed && choice(null, [[true, 'In the strip'], [false, 'On the photo']], value === 'STRIP', v => onchange(v ? 'STRIP' : value === 'STRIP' ? 'TOP_LEFT' : value)),
  value !== 'STRIP' && h('div.place', null, PLACES.map(p => h('button', { class: p === value ? 'on' : '', 'aria-label': p.toLowerCase().replace('_', ' '), 'aria-pressed': '' + (p === value), onclick: () => onchange(p) }))));

const SWATCHES = [0xffffff, 0xffc83d, 0x63d297, 0xff8a7a, 0x1f6b45, 0x0b1410];
const hex = c => '#' + c.toString(16).padStart(6, '0');
/** [live] follows the finger in the phone's color picker without redrawing the page under it. */
export function color(title, value, onchange, live) {
  const custom = !SWATCHES.includes(value);
  const dot = h('i', { class: custom ? '' : 'wheel', style: custom ? 'background:' + hex(value) : null });
  return h('div', { style: 'margin-top:12px' }, title, h('div.colors', null,
    SWATCHES.map(c => h('button', { class: c === value ? 'on' : '', 'aria-label': `${title}, ${hex(c)}`, onclick: () => onchange(c) }, h('i', { style: 'background:' + hex(c) }))),
    h('label', { class: custom ? 'on' : '' }, dot, h('input', {
      type: 'color', value: hex(value), 'aria-label': title + ', other color',
      oninput: e => { dot.className = ''; dot.style.background = e.target.value; live(parseInt(e.target.value.slice(1), 16)); }, onchange: e => onchange(parseInt(e.target.value.slice(1), 16)),
    }))));
}

/** Buttons are [label, action, class]. The action runs inside the tap, which sharing and the camera need. */
export function ask(title, body, ...buttons) {
  const d = h('dialog', { 'aria-label': title, oncancel: () => d.remove() }, h('h3', null, title), h('div', null, body),
    h('div.ends', null, buttons.map(([label, act, cls = '']) => link(label, () => { d.close(); d.remove(); act?.(); }, cls))));
  document.body.append(d);
  d.showModal();
  return d;
}

let toastTimer, waiting = '';
/** News that nobody asked for waits until the message on the screen is gone. */
export function toast(text, canWait) {
  const shown = document.querySelector('.toast');
  if (canWait && shown) { waiting = text; return; }
  shown?.remove();
  clearTimeout(toastTimer);
  if (!text) [text, waiting] = [waiting, ''];
  if (!text) return;
  document.body.append(h('div.toast', { role: 'status' }, text));
  toastTimer = setTimeout(() => toast(''), 4000);
}

/** Must be called from a button: iPhones open the picker only after a tap. */
export function chooseFile(accept, use, capture) {
  const input = h('input', { type: 'file', accept, capture, style: 'display:none', onchange: () => { const f = input.files[0]; input.remove(); if (f) use(f); }, oncancel: () => input.remove() });
  document.body.append(input);
  input.click();
}
