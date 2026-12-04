import { icon } from './icons.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36));
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const sleep = ms => new Promise(r => setTimeout(r, ms));

export function debounce(fn, ms) {
  let t;
  const d = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  d.flush = (...a) => { clearTimeout(t); fn(...a); };
  return d;
}

// ---------- Toast ----------
let toastTimer;
export function toast(text) {
  const root = $('#toast-root');
  root.innerHTML = `<div class="toast glass-pill">${icon('check-circle', 18)}<span>${esc(text)}</span></div>`;
  const el = root.firstElementChild;
  requestAnimationFrame(() => el.classList.add('show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.classList.remove('show'); setTimeout(() => (root.innerHTML = ''), 400); }, 2400);
}

// ---------- Modal sheet ----------
export function openModal(html, { onClose, wide = false } = {}) {
  const root = $('#modal-root');
  root.innerHTML = `<div class="scrim"><div class="sheet glass-card ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">${html}</div></div>`;
  const scrim = root.firstElementChild;
  const sheet = scrim.firstElementChild;
  requestAnimationFrame(() => scrim.classList.add('show'));
  const close = () => {
    scrim.classList.remove('show');
    setTimeout(() => { if (root.firstElementChild === scrim) root.innerHTML = ''; onClose && onClose(); }, 260);
  };
  scrim.addEventListener('pointerdown', e => { if (e.target === scrim) close(); });
  sheet.addEventListener('click', e => { if (e.target.closest('[data-close]')) close(); });
  return { el: sheet, close };
}

// ---------- Popover / context menu ----------
let activePopover = null;
export function closePopover() {
  if (activePopover) { activePopover.remove(); activePopover = null; }
}
document.addEventListener('pointerdown', e => {
  if (activePopover && !activePopover.contains(e.target) && !e.target.closest('[data-popover-anchor]')) closePopover();
}, true);

/** Show a glass popover anchored to an element (or an {x,y} point). Returns the popover element. */
export function openPopover(anchor, html, { align = 'end', placement = 'below', parent = document.body, width } = {}) {
  closePopover();
  const pop = document.createElement('div');
  pop.className = 'popover glass-card';
  pop.innerHTML = html;
  if (width) pop.style.width = width + 'px';
  parent.appendChild(pop);
  const r = anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : { left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y, width: 0, height: 0 };
  const pw = pop.offsetWidth, ph = pop.offsetHeight;
  let x = align === 'end' ? r.right - pw : align === 'center' ? r.left + r.width / 2 - pw / 2 : r.left;
  let y = placement === 'below' ? r.bottom + 8 : r.top - ph - 8;
  if (placement === 'below' && y + ph > innerHeight - 12) y = Math.max(12, r.top - ph - 8);
  x = clamp(x, 12, innerWidth - pw - 12);
  y = clamp(y, 12, innerHeight - ph - 12);
  pop.style.left = x + 'px';
  pop.style.top = y + 'px';
  requestAnimationFrame(() => pop.classList.add('show'));
  activePopover = pop;
  return pop;
}

/** Small action menu. items: [{label, icon, danger, action, divider}] */
export function openMenu(anchor, items, opts = {}) {
  const html = `<div class="menu">${items.map((it, i) =>
    it.divider ? '<div class="menu-sep"></div>' :
      `<button class="menu-item ${it.danger ? 'danger' : ''} ${it.active ? 'active' : ''}" data-i="${i}">${it.icon ? icon(it.icon, 18) : '<span class="ic-gap"></span>'}<span>${esc(it.label)}</span>${it.active ? icon('check', 16, 'menu-check') : ''}</button>`
  ).join('')}</div>`;
  const pop = openPopover(anchor, html, opts);
  pop.addEventListener('click', e => {
    const b = e.target.closest('.menu-item');
    if (!b) return;
    const it = items[+b.dataset.i];
    closePopover();
    it.action && it.action();
  });
  return pop;
}

export const fmtBytes = n => n > 1e9 ? (n / 1e9).toFixed(1) + ' GB' : n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB';

export function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}
