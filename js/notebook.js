import { itemById, patchItem } from './store.js';
import { db } from './db.js';
import { icon } from './icons.js';
import { INK_COLORS } from './mock.js';
import { $, $$, esc, uid, clamp, debounce, openMenu, toast, download } from './ui.js';

const W = 816, H = 1056;          // logical page size (US Letter @ 96dpi) — drawings are stored in these units
const TOOLS = [['pen', 'pen', 'Pen'], ['hl', 'highlighter', 'Highlighter'], ['eraser', 'eraser', 'Eraser'], ['text', 'textbox', 'Text box'], ['lasso', 'lasso', 'Lasso']];
const WIDTHS = [2, 4, 8];

// ------------------------------------------------------------------ full-screen notebook
export async function mount(layer, item, { onClose }) {
  layer.innerHTML = `<div class="nb-full"><div class="nb-top">
      <div class="pill glass-pill"><button class="icon-btn" data-n="back" aria-label="Back to library">${icon('chevron-left', 22)}</button><input class="nb-title" value="${esc(item.title)}" aria-label="Notebook title"></div>
      <div class="pill glass-pill"><button class="icon-btn" data-n="undo" aria-label="Undo">${icon('undo', 20)}</button><button class="icon-btn" data-n="redo" aria-label="Redo">${icon('redo', 20)}</button>
        <button class="icon-btn" data-n="paper" aria-label="Paper style">${icon('file', 20)}</button><button class="icon-btn" data-n="export" aria-label="Export page">${icon('share', 20)}</button></div>
    </div><div class="nb-body"></div></div>`;
  const root = layer.firstElementChild;
  const ed = await createEditor($('.nb-body', root), item, { compact: false });
  const title = $('.nb-title', root);
  title.addEventListener('input', debounce(() => patchItem(item.id, { title: title.value.trim() || 'Untitled Notebook' }, { silent: true }), 300));
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-n]'); if (!b) return;
    ({
      back: () => onClose(), undo: () => ed.undo(), redo: () => ed.redo(), export: () => ed.exportPNG(),
      paper: () => openMenu(b, ['blank', 'lined', 'dots', 'grid'].map(p => ({ label: p === 'dots' ? 'Dot Grid' : p[0].toUpperCase() + p.slice(1), active: ed.paper === p, action: () => ed.setPaper(p) })))
    }[b.dataset.n])();
  });
  document.addEventListener('keydown', ed._k = e => {
    if (e.target.matches?.('input, textarea, [contenteditable]')) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? ed.redo() : ed.undo(); }
  });
  return { destroy: async () => { document.removeEventListener('keydown', ed._k); await ed.destroy(); } };
}

export async function createEditor(container, item, { compact }) {
  const ed = new NotebookEditor(container, itemById(item.id) || item, compact);
  await ed.init();
  return ed;
}

// ------------------------------------------------------------------ editor
class NotebookEditor {
  constructor(container, item, compact) {
    this.c = container; this.item = item; this.compact = compact;
    this.page = 0; this.pageCount = item.pageCount || 1; this.paper = item.paper || 'lined';
    this.tool = 'pen'; this.color = 'black'; this.width = 4;
    this.strokes = []; this.texts = []; this.hist = []; this.hi = -1; this.sel = null; this.scale = 1; this.sawPen = false;
    this.dock = compact ? 'left' : 'bottom';
    this.save = debounce(() => this.persist(), 350);
  }

  async init() {
    this.c.innerHTML = `<div class="nbe ${this.compact ? 'compact' : ''}">
      <div class="desk"><div class="nb-wrap"><div class="nb-sheet">
        <div class="paper"></div><canvas class="ink"></canvas><canvas class="ui"></canvas>
        <div class="texts"></div><div class="selbox hidden"><button class="icon-btn sm" data-sel="del" aria-label="Delete selection">${icon('trash', 16)}</button></div>
      </div></div></div>
      <div class="page-nav glass-pill">
        <button class="icon-btn sm" data-p="prev" aria-label="Previous page">${icon('chevron-left', 17)}</button><span class="pn"></span>
        <button class="icon-btn sm" data-p="next" aria-label="Next page">${icon('chevron-right', 17)}</button><i class="sepv"></i>
        <button class="icon-btn sm" data-p="add" aria-label="Add page">${icon('plus', 17)}</button></div>
      <div class="palette glass-card lift"></div></div>`;
    this.root = this.c.firstElementChild;
    this.desk = $('.desk', this.root); this.sheet = $('.nb-sheet', this.root); this.wrap = $('.nb-wrap', this.root);
    this.ink = $('.ink', this.root); this.uiC = $('.ui', this.root); this.textsEl = $('.texts', this.root); this.selbox = $('.selbox', this.root);
    this.palette = $('.palette', this.root);
    this.sheet.style.width = W + 'px'; this.sheet.style.height = H + 'px';
    this.paperEl = $('.paper', this.root); this.setPaper(this.paper, false);
    this.ro = new ResizeObserver(() => this.layout()); this.ro.observe(this.desk);
    this.bindPointer(); this.bindChrome(); this.buildPalette();
    await this.loadPage(0);
    this.layout();
    requestAnimationFrame(() => this.placePalette(false));
  }

  async destroy() { this.ro && this.ro.disconnect(); this.save.flush(); await this.persist(); }

  // ---------------------------------------------------------------- layout
  layout() {
    const r = this.desk.getBoundingClientRect(); if (!r.width) return;
    const padX = this.compact ? 20 : 60, padT = this.compact ? 56 : 92, padB = this.compact ? 20 : 40;
    this.scale = clamp(Math.min((r.width - padX * 2) / W, (r.height - padT - padB) / H), .2, 1.6);
    this.wrap.style.width = W * this.scale + 'px'; this.wrap.style.height = H * this.scale + 'px';
    this.wrap.style.marginTop = padT + 'px';
    this.sheet.style.transform = `scale(${this.scale})`;
    const dpr = clamp((devicePixelRatio || 1) * this.scale, 1, 3.2); this.res = dpr;
    for (const cv of [this.ink, this.uiC]) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
    this.redraw(); this.placePalette(false);
  }
  setPaper(p, persist = true) {
    this.paper = p; this.paperEl.className = 'paper paper-' + p;
    if (persist) patchItem(this.item.id, { paper: p }, { silent: true });
  }

  // ---------------------------------------------------------------- data
  async loadPage(p) {
    await this.persist();
    this.page = clamp(p, 0, this.pageCount - 1);
    const rec = await db.get('nbpages', `${this.item.id}:${this.page}`);
    this.strokes = rec ? rec.strokes : []; this.texts = rec ? rec.texts : [];
    this.hist = []; this.hi = -1; this.snap(); this.clearSel();
    this.renderTexts(); this.redraw(); this.updateNav();
  }
  async persist() {
    if (!this.dirty) return;
    this.dirty = false;
    await db.put('nbpages', { id: `${this.item.id}:${this.page}`, itemId: this.item.id, page: this.page, strokes: this.strokes, texts: this.texts });
    if (this.pageCount !== this.item.pageCount) { this.item.pageCount = this.pageCount; patchItem(this.item.id, { pageCount: this.pageCount }, { silent: true }); }
  }
  touch() { this.dirty = true; this.save(); }
  snap() {
    this.hist = this.hist.slice(0, this.hi + 1);
    this.hist.push({ strokes: this.strokes.slice(), texts: this.texts.map(t => ({ ...t })) });
    if (this.hist.length > 80) this.hist.shift();
    this.hi = this.hist.length - 1;
  }
  undo() { if (this.hi > 0) { this.hi--; this.restore(); } }
  redo() { if (this.hi < this.hist.length - 1) { this.hi++; this.restore(); } }
  restore() {
    const h = this.hist[this.hi]; this.strokes = h.strokes.slice(); this.texts = h.texts.map(t => ({ ...t }));
    this.clearSel(); this.renderTexts(); this.redraw(); this.touch();
  }
  async goPage(p) { if (p < 0 || p >= this.pageCount) return; await this.loadPage(p); }
  async addPage() { await this.persist(); this.pageCount++; this.item.pageCount = this.pageCount; patchItem(this.item.id, { pageCount: this.pageCount }, { silent: true }); await this.loadPage(this.pageCount - 1); this.dirty = true; this.save(); }
  updateNav() {
    $('.pn', this.root).textContent = `${this.page + 1} / ${this.pageCount}`;
    $('[data-p="prev"]', this.root).disabled = this.page === 0; $('[data-p="next"]', this.root).disabled = this.page >= this.pageCount - 1;
  }

  // ---------------------------------------------------------------- drawing
  redraw() {
    const ctx = this.ink.getContext('2d'); const r = this.res || 1;
    ctx.setTransform(r, 0, 0, r, 0, 0); ctx.clearRect(0, 0, W, H);
    for (const s of this.strokes) drawStroke(ctx, s);
  }
  pt(e) { const b = this.sheet.getBoundingClientRect(); return [(e.clientX - b.left) / this.scale, (e.clientY - b.top) / this.scale]; }

  bindPointer() {
    const el = this.sheet;
    let cur = null, lasso = null, move = null, erased = null;
    const ui = () => { const c = this.uiC.getContext('2d'); c.setTransform(this.res, 0, 0, this.res, 0, 0); return c; };

    el.addEventListener('pointerdown', e => {
      if (e.target.closest('.tb, .selbox')) return;
      if (e.pointerType === 'pen') this.sawPen = true;
      if (e.pointerType === 'touch' && this.sawPen) return;           // palm rejection once a Pencil has been seen
      if (e.button > 0) return;
      const [x, y] = this.pt(e);
      if (this.tool === 'text') { this.addText(x, y); e.preventDefault(); return; }
      cap(el, e.pointerId); e.preventDefault();
      if (this.tool === 'pen' || this.tool === 'hl') {
        cur = { id: uid(), tool: this.tool, color: INK_COLORS[this.color], width: this.width, pts: [[x, y, pressure(e)]] };
        this.drawLive(cur, true);
      } else if (this.tool === 'eraser') { erased = new Set(); this.eraseAt(x, y, erased); }
      else if (this.tool === 'lasso') {
        if (this.sel && inBox(this.sel.box, x, y)) move = { sx: x, sy: y, orig: this.strokes.slice() };
        else { this.clearSel(); lasso = [[x, y]]; }
      }
    });
    el.addEventListener('pointermove', e => {
      if (!cur && !lasso && !move && !erased) return;
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      for (const ev of (evs.length ? evs : [e])) {
        const [x, y] = this.pt(ev);
        if (cur) { cur.pts.push([x, y, pressure(ev)]); this.drawLive(cur, false); }
        else if (erased) this.eraseAt(x, y, erased);
        else if (lasso) { lasso.push([x, y]); const c = ui(); c.clearRect(0, 0, W, H); c.save(); c.setLineDash([6, 5]); c.strokeStyle = '#5B6CF9'; c.lineWidth = 1.6; c.fillStyle = 'rgba(91,108,249,.08)'; c.beginPath(); lasso.forEach(([a, b], i) => i ? c.lineTo(a, b) : c.moveTo(a, b)); c.closePath(); c.fill(); c.stroke(); c.restore(); }
        else if (move) {
          const dx = x - move.sx, dy = y - move.sy;
          this.strokes = move.orig.map(s => this.sel.ids.has(s.id) ? { ...s, pts: s.pts.map(([a, b, p]) => [a + dx, b + dy, p]) } : s);
          this.sel.box = shift(this.sel.box0, dx, dy); this.positionSel(); this.redraw();
        }
      }
    });
    const end = e => {
      if (cur) { this.strokes.push(cur); cur = null; this.snap(); this.touch(); this.redraw(); }
      else if (erased) { if (erased.size) { this.snap(); this.touch(); } erased = null; }
      else if (lasso) {
        const c = ui(); c.clearRect(0, 0, W, H);
        const ids = new Set(this.strokes.filter(s => frac(s.pts, lasso) >= .5).map(s => s.id));
        if (ids.size) { this.sel = { ids, box: bboxOf(this.strokes.filter(s => ids.has(s.id))) }; this.sel.box0 = this.sel.box; this.positionSel(); }
        lasso = null;
      } else if (move) { this.sel.box0 = this.sel.box; move = null; this.snap(); this.touch(); }
    };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  }

  drawLive(s, first) {
    const ctx = this.ink.getContext('2d'); ctx.setTransform(this.res, 0, 0, this.res, 0, 0);
    if (s.tool === 'hl') { this.redraw(); drawStroke(ctx, s); return; }     // keep highlighter single-pass
    const n = s.pts.length; if (first || n < 2) { drawStroke(ctx, { ...s, pts: [s.pts[0], s.pts[0]] }); return; }
    drawStroke(ctx, { ...s, pts: s.pts.slice(Math.max(0, n - 4)) });
  }

  eraseAt(x, y, set) {
    const r = 10 / Math.max(.5, 1);
    const hit = this.strokes.filter(s => !set.has(s.id) && s.pts.some(([a, b]) => Math.hypot(a - x, b - y) < r + (s.tool === 'hl' ? s.width * 2.5 : s.width / 2)));
    if (!hit.length) return;
    hit.forEach(s => set.add(s.id));
    this.strokes = this.strokes.filter(s => !set.has(s.id)); this.redraw();
  }

  // ---------------------------------------------------------------- lasso selection box
  positionSel() {
    if (!this.sel) return; const b = this.sel.box;
    Object.assign(this.selbox.style, { left: b[0] - 8 + 'px', top: b[1] - 8 + 'px', width: b[2] - b[0] + 16 + 'px', height: b[3] - b[1] + 16 + 'px' });
    this.selbox.classList.remove('hidden');
  }
  clearSel() { this.sel = null; this.selbox && this.selbox.classList.add('hidden'); if (this.uiC) this.uiC.getContext('2d').clearRect(0, 0, this.uiC.width, this.uiC.height); }

  // ---------------------------------------------------------------- text boxes
  addText(x, y) {
    const t = { id: uid(), x: Math.max(10, x - 20), y: Math.max(10, y - 16), w: 300, text: '', size: 22, bold: false };
    this.texts.push(t); this.snap(); this.touch(); this.renderTexts(t.id);
  }
  renderTexts(focusId) {
    this.textsEl.innerHTML = '';
    this.textsEl.classList.toggle('editing', this.tool === 'text');
    for (const t of this.texts) {
      const d = document.createElement('div'); d.className = 'tb'; d.dataset.id = t.id;
      d.style.cssText = `left:${t.x}px;top:${t.y}px;width:${t.w}px;font-size:${t.size}px;font-weight:${t.bold ? 700 : 400}`;
      d.innerHTML = `<div class="tb-tools"><span class="mv" aria-label="Move">${icon('move', 14)}</span><span class="dl" aria-label="Delete">${icon('trash', 14)}</span></div><div class="tb-body" contenteditable="${this.tool === 'text' ? 'plaintext-only' : 'false'}" spellcheck="false" data-ph="Type here…"></div>`;
      const body = $('.tb-body', d); body.textContent = t.text;
      body.addEventListener('input', () => { t.text = body.textContent; this.touch(); });
      body.addEventListener('blur', () => { if (this.hist[this.hi] && this.hist[this.hi].texts.find(x => x.id === t.id)?.text !== t.text) this.snap(); });
      $('.dl', d).addEventListener('click', () => { this.texts = this.texts.filter(x => x.id !== t.id); this.snap(); this.touch(); this.renderTexts(); });
      const mv = $('.mv', d); let st = null;
      mv.addEventListener('pointerdown', e => { st = { sx: e.clientX, sy: e.clientY, x: t.x, y: t.y }; cap(mv, e.pointerId); e.preventDefault(); });
      mv.addEventListener('pointermove', e => { if (!st) return; t.x = st.x + (e.clientX - st.sx) / this.scale; t.y = st.y + (e.clientY - st.sy) / this.scale; d.style.left = t.x + 'px'; d.style.top = t.y + 'px'; });
      mv.addEventListener('pointerup', () => { if (st) { st = null; this.snap(); this.touch(); } });
      this.textsEl.appendChild(d);
      if (focusId === t.id) setTimeout(() => body.focus(), 30);
    }
  }

  // ---------------------------------------------------------------- chrome
  bindChrome() {
    $('.page-nav', this.root).addEventListener('click', e => {
      const b = e.target.closest('[data-p]'); if (!b) return;
      ({ prev: () => this.goPage(this.page - 1), next: () => this.goPage(this.page + 1), add: () => this.addPage() }[b.dataset.p])();
    });
    this.selbox.addEventListener('click', e => {
      if (e.target.closest('[data-sel="del"]') && this.sel) { this.strokes = this.strokes.filter(s => !this.sel.ids.has(s.id)); this.clearSel(); this.snap(); this.touch(); this.redraw(); }
    });
  }

  buildPalette() {
    const p = this.palette;
    p.innerHTML = `<div class="grip" aria-label="Move palette">${icon('grip', 18)}</div>
      <div class="grp tools">${TOOLS.map(([k, ic, l]) => `<button class="tool ${this.tool === k ? 'on' : ''}" data-tool="${k}" aria-label="${l}">${icon(ic, 21)}</button>`).join('')}</div><i class="sepv"></i>
      <div class="grp colors">${Object.entries(INK_COLORS).map(([k, c]) => `<button class="cdot ${this.color === k ? 'on' : ''}" data-color="${k}" style="--c:${c}" aria-label="${k} ink"></button>`).join('')}</div><i class="sepv"></i>
      <div class="grp widths">${WIDTHS.map((w, i) => `<button class="wdot ${this.width === w ? 'on' : ''}" data-w="${w}" aria-label="Stroke width ${i + 1}"><i style="width:${6 + i * 5}px;height:${6 + i * 5}px"></i></button>`).join('')}</div>`;
    p.addEventListener('click', e => {
      const t = e.target.closest('[data-tool]'), c = e.target.closest('[data-color]'), w = e.target.closest('[data-w]');
      if (t) { this.tool = t.dataset.tool; if (this.tool !== 'lasso') this.clearSel(); this.textsEl.classList.toggle('editing', this.tool === 'text'); $$('.tb-body', this.root).forEach(b => b.setAttribute('contenteditable', this.tool === 'text' ? 'plaintext-only' : 'false')); this.sheet.dataset.tool = this.tool; }
      if (c) this.color = c.dataset.color; if (w) this.width = +w.dataset.w;
      $$('[data-tool]', p).forEach(b => b.classList.toggle('on', b.dataset.tool === this.tool));
      $$('[data-color]', p).forEach(b => b.classList.toggle('on', b.dataset.color === this.color));
      $$('[data-w]', p).forEach(b => b.classList.toggle('on', +b.dataset.w === this.width));
    });
    this.sheet.dataset.tool = this.tool;
    // drag to move, snap to nearest edge
    const grip = $('.grip', p); let st = null;
    grip.addEventListener('pointerdown', e => { const r = p.getBoundingClientRect(); st = { dx: e.clientX - r.left, dy: e.clientY - r.top }; cap(grip, e.pointerId); p.classList.add('dragging'); e.preventDefault(); });
    grip.addEventListener('pointermove', e => { if (!st) return; st.px = e.clientX; st.py = e.clientY; const rr = this.root.getBoundingClientRect(); p.style.left = e.clientX - rr.left - st.dx + 'px'; p.style.top = e.clientY - rr.top - st.dy + 'px'; });
    const drop = () => {
      if (!st) return; const last = st; st = null;
      const rr = this.root.getBoundingClientRect();
      p.classList.remove('dragging');
      const cx = (last.px ?? rr.left + rr.width / 2) - rr.left, cy = (last.py ?? rr.top + rr.height) - rr.top;
      const docks = this.compact ? ['left', 'right'] : ['top', 'bottom', 'left', 'right'];
      const pos = { top: [rr.width / 2, 92], bottom: [rr.width / 2, rr.height - 52], left: [46, rr.height / 2], right: [rr.width - 46, rr.height / 2] };
      this.dock = docks.sort((a, b) => Math.hypot(pos[a][0] - cx, pos[a][1] - cy) - Math.hypot(pos[b][0] - cx, pos[b][1] - cy))[0];
      this.placePalette(true);
    };
    grip.addEventListener('pointerup', drop); grip.addEventListener('pointercancel', drop);
  }

  placePalette(animate) {
    const p = this.palette, rr = this.root.getBoundingClientRect(); if (!rr.width) return;
    const vert = this.dock === 'left' || this.dock === 'right';
    p.classList.toggle('vert', vert);
    const w = p.offsetWidth, h = p.offsetHeight;
    const pos = { top: [rr.width / 2, (this.compact ? 56 : 92)], bottom: [rr.width / 2, rr.height - 52], left: [46, rr.height / 2 + (this.compact ? 20 : 30)], right: [rr.width - 46, rr.height / 2 + (this.compact ? 20 : 30)] }[this.dock];
    p.style.transition = animate ? '' : 'none';
    p.style.left = clamp(pos[0] - w / 2, 8, rr.width - w - 8) + 'px'; p.style.top = clamp(pos[1] - h / 2, 8, rr.height - h - 8) + 'px';
    if (!animate) requestAnimationFrame(() => (p.style.transition = ''));
  }

  // ---------------------------------------------------------------- export
  exportPNG() {
    const s = 2, cv = document.createElement('canvas'); cv.width = W * s; cv.height = H * s;
    const ctx = cv.getContext('2d'); ctx.scale(s, s);
    ctx.fillStyle = '#FFFDF8'; ctx.fillRect(0, 0, W, H); paintPaper(ctx, this.paper);
    for (const st of this.strokes) drawStroke(ctx, st);
    ctx.fillStyle = '#1F2433';
    for (const t of this.texts) {
      ctx.font = `${t.bold ? 700 : 400} ${t.size}px -apple-system, system-ui, sans-serif`;
      let y = t.y + 6 + t.size; for (const line of (t.text || '').split('\n')) { ctx.fillText(line, t.x + 8, y, t.w - 16); y += t.size * 1.35; }
    }
    cv.toBlob(b => { download(b, `${this.item.title} — page ${this.page + 1}.png`); toast('Page exported as image'); }, 'image/png');
  }
}

// ------------------------------------------------------------------ helpers
const pressure = e => (e.pointerType === 'pen' || (e.pointerType === 'touch' && e.pressure > 0 && e.pressure < 1)) && e.pressure > 0 ? e.pressure : .5;

function drawStroke(ctx, s) {
  const pts = s.pts; if (!pts.length) return;
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = s.color; ctx.fillStyle = s.color;
  if (s.tool === 'hl') {
    ctx.globalAlpha = .42; ctx.globalCompositeOperation = 'multiply'; ctx.lineWidth = s.width * 5; ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    if (pts.length === 1) ctx.lineTo(pts[0][0] + .1, pts[0][1]); ctx.stroke();
  } else if (pts.length < 3) {
    ctx.beginPath(); ctx.arc(pts[0][0], pts[0][1], s.width * (.4 + (pts[0][2] || .5) * .7) / 2 + .3, 0, Math.PI * 2); ctx.fill();
    if (pts.length === 2) { ctx.lineWidth = s.width * (.55 + (pts[1][2] || .5) * .8); ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); ctx.lineTo(pts[1][0], pts[1][1]); ctx.stroke(); }
  } else {
    for (let i = 1; i < pts.length - 1; i++) {
      const p0 = pts[i - 1], p1 = pts[i], p2 = pts[i + 1];
      const m1 = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2], m2 = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2];
      ctx.lineWidth = s.width * (.55 + (p1[2] || .5) * .8);
      ctx.beginPath(); ctx.moveTo(m1[0], m1[1]); ctx.quadraticCurveTo(p1[0], p1[1], m2[0], m2[1]); ctx.stroke();
    }
  }
  ctx.restore();
}

function paintPaper(ctx, style) {
  ctx.save(); ctx.lineWidth = 1;
  if (style === 'lined') { ctx.strokeStyle = 'rgba(143,168,207,.45)'; for (let y = 32; y < H; y += 32) { ctx.beginPath(); ctx.moveTo(0, y + .5); ctx.lineTo(W, y + .5); ctx.stroke(); } ctx.strokeStyle = 'rgba(229,139,139,.5)'; ctx.beginPath(); ctx.moveTo(64.5, 0); ctx.lineTo(64.5, H); ctx.stroke(); }
  if (style === 'grid') { ctx.strokeStyle = 'rgba(143,168,207,.5)'; for (let y = 28; y < H; y += 28) { ctx.beginPath(); ctx.moveTo(0, y + .5); ctx.lineTo(W, y + .5); ctx.stroke(); } for (let x = 28; x < W; x += 28) { ctx.beginPath(); ctx.moveTo(x + .5, 0); ctx.lineTo(x + .5, H); ctx.stroke(); } }
  if (style === 'dots') { ctx.fillStyle = 'rgba(124,141,175,.6)'; for (let y = 28; y < H; y += 28) for (let x = 28; x < W; x += 28) { ctx.beginPath(); ctx.arc(x, y, 1.4, 0, Math.PI * 2); ctx.fill(); } }
  ctx.restore();
}

function inBox(b, x, y) { return x >= b[0] - 8 && x <= b[2] + 8 && y >= b[1] - 8 && y <= b[3] + 8; }
function shift(b, dx, dy) { return [b[0] + dx, b[1] + dy, b[2] + dx, b[3] + dy]; }
function bboxOf(strokes) {
  let a = 1e9, b = 1e9, c = -1e9, d = -1e9;
  for (const s of strokes) for (const [x, y] of s.pts) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
  return [a, b, c, d];
}
function inPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function frac(pts, poly) { let n = 0; for (const [x, y] of pts) if (inPoly(x, y, poly)) n++; return n / pts.length; }

function cap(el, id) { try { el.setPointerCapture(id); } catch { /* synthetic or released pointer */ } }
