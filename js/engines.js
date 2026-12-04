// Content engines. The reader talks to all three through the same small interface:
//   open(), destroy(), next(), prev(), seekFraction(f), goKey(key), toc(), chapterMarks(), search(q),
//   fraction, pageLabel, chapterTitle, bookmarkKey(), applyTheme(), applyTypo(), makeHighlight(sel,color),
//   renderHighlights(), readChunks(), focusChunk(i), setReading(i,p)
// and report back through the `ctx` object (onRelocate, onTap, onSelect, onHighlightTap, getHighlights).
import { samplePage, sampleSearch, HL_COLORS } from './mock.js';
import { db } from './db.js';
import { loadPdfjs, loadEpub } from './importer.js';
import { uid, esc, clamp } from './ui.js';

const FONT_STACKS = {
  serif: '"New York", ui-serif, "Iowan Old Style", Georgia, serif',
  sans: '-apple-system, "SF Pro Text", system-ui, sans-serif',
  rounded: 'ui-rounded, "SF Pro Rounded", system-ui, sans-serif',
  mono: 'ui-monospace, "SF Mono", Menlo, monospace'
};
export const THEMES = {
  light: { bg: '#FCFCFD', fg: '#1B1D24', surface: '#FFFFFF' },
  sepia: { bg: '#F4ECD8', fg: '#4A3826', surface: '#FBF5E6' },
  dark: { bg: '#121214', fg: '#DCDCE0', surface: '#1D1D21' }
};

// shared: animate a page element in/out
function slide(host, oldEl, newEl, dir) {
  newEl.style.position = 'absolute'; newEl.style.inset = '0';
  host.appendChild(newEl);
  if (!oldEl || !dir) { oldEl && oldEl.remove(); return; }
  const o = oldEl.animate([{ transform: 'none', opacity: 1 }, { transform: `translateX(${-dir * 14}%)`, opacity: 0 }], { duration: 320, easing: 'cubic-bezier(.22,.9,.28,1)', fill: 'forwards' });
  newEl.animate([{ transform: `translateX(${dir * 14}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 320, easing: 'cubic-bezier(.22,.9,.28,1)' });
  o.finished.then(() => oldEl.remove());
}

// =====================================================================================
//  SampleEngine — synthesized pages for the built-in demo library
// =====================================================================================
export class SampleEngine {
  constructor(item, host, ctx) {
    this.item = item; this.host = host; this.ctx = ctx;
    this.page = Math.min(item.lastPage || 0, item.pageCount - 1);
    this.total = item.pageCount;
    this.pageEl = null; this.reading = null;
  }
  async open() {
    this.host.classList.add('sample-host');
    this.render(0);
    this.bindInput();
  }
  destroy() { document.removeEventListener('selectionchange', this._sel); this.host.innerHTML = ''; }

  get fraction() { return this.total > 1 ? this.page / (this.total - 1) : 0; }
  get pageLabel() { return `Page ${this.page + 1} of ${this.total}`; }
  get chapterTitle() { return samplePage(this.item, this.page).chapterTitle; }
  bookmarkKey() { return this.page; }
  goKey(k) { this.goPage(k); }
  toc() { return this.item.chapters.map(c => ({ title: c.title, label: String(c.start + 1), go: () => this.goPage(c.start) })); }
  chapterMarks() { return this.item.chapters.slice(1).map(c => c.start / Math.max(this.total - 1, 1)); }

  next() { this.goPage(this.page + 1); }
  prev() { this.goPage(this.page - 1); }
  seekFraction(f) { this.goPage(Math.round(f * (this.total - 1)), false); }
  goPage(p, animate = true) {
    p = clamp(p, 0, this.total - 1);
    if (p === this.page) return;
    const dir = animate ? Math.sign(p - this.page) : 0;
    this.page = p; this.render(dir);
  }

  render(dir) {
    const c = samplePage(this.item, this.page);
    const el = document.createElement('div');
    el.className = 'sp ' + (this.item.format === 'pdf' ? 'sp-pdf' : 'sp-flow');
    const hls = this.ctx.getHighlights().filter(h => h.page === this.page);
    const paras = c.paragraphs.map((t, i) => this.paraHTML(t, i, hls.filter(h => h.para === i))).join('');
    if (this.item.format === 'pdf') {
      el.innerHTML = `<div class="paper"><div class="p-head"><span>${esc(this.item.title.toUpperCase())}</span><span>${esc(c.chapterTitle.toUpperCase())}</span></div><hr>
        ${c.isStart ? `<div class="p-chap"><small>Chapter ${c.chapterIndex + 1}</small><h2>${esc(c.chapterTitle)}</h2></div>` : ''}
        ${paras}${c.figure ? `<figure><div class="fig"></div><figcaption>${esc(c.figure)}</figcaption></figure>` : ''}
        <div class="p-foot">${this.page + 1}</div></div>`;
    } else {
      el.innerHTML = `<div class="flow">
        ${c.isStart ? `<div class="chap"><small>CHAPTER ${c.chapterIndex + 1}</small><h2>${esc(c.chapterTitle)}</h2><i></i></div>` : ''}
        ${paras}<div class="p-foot">${this.page + 1}</div></div>`;
    }
    slide(this.host, this.pageEl, el, dir);
    this.pageEl = el;
    this.chunks = null;
    this.ctx.onRelocate();
  }

  paraHTML(text, i, hls) {
    const sorted = hls.slice().sort((a, b) => a.start - b.start);
    let out = '', pos = 0;
    for (const h of sorted) {
      if (h.start < pos) continue;
      out += esc(text.slice(pos, h.start));
      out += `<mark class="hl" data-id="${h.id}" style="--hl:${HL_COLORS[h.color]}">${esc(text.slice(h.start, h.end))}</mark>`;
      pos = h.end;
    }
    out += esc(text.slice(pos));
    const notes = hls.filter(h => h.note).map(h => `<button class="margin-note" data-id="${h.id}" style="--hl:${HL_COLORS[h.color]}"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15.5 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8.5L15.5 3Z"/><path d="M15 3v6h6M8 13h8M8 17h5"/></svg><span>${esc(h.note)}</span></button>`).join('');
    return `<div class="pw" data-i="${i}"><p class="para" data-i="${i}">${out}</p>${notes}</div>`;
  }

  renderHighlights() { this.render(0); }

  bindInput() {
    const host = this.host;
    // tap / swipe
    let sx, sy, st, moved;
    host.addEventListener('pointerdown', e => { sx = e.clientX; sy = e.clientY; st = Date.now(); moved = false; });
    host.addEventListener('pointermove', e => { if (Math.hypot(e.clientX - sx, e.clientY - sy) > 10) moved = true; });
    host.addEventListener('pointerup', e => {
      const dx = e.clientX - sx, dy = e.clientY - sy;
      const selecting = !getSelection().isCollapsed;
      if (e.pointerType !== 'mouse' && Math.abs(dx) > 70 && Math.abs(dy) < Math.abs(dx) * .6 && !selecting) { dx < 0 ? this.next() : this.prev(); return; }
      if (!moved && Date.now() - st < 380 && !selecting) {
        const mk = e.target.closest('.hl, .margin-note');
        if (mk) { this.ctx.onHighlightTap(mk.dataset.id, mk.getBoundingClientRect()); return; }
        const r = host.getBoundingClientRect();
        this.ctx.onTap((e.clientX - r.left) / r.width);
      }
    });
    // selection → pill
    let t;
    this._sel = () => { clearTimeout(t); t = setTimeout(() => this.readSelection(), 180); };
    document.addEventListener('selectionchange', this._sel);
  }

  readSelection() {
    const sel = getSelection();
    if (!sel.rangeCount || sel.isCollapsed) { this.ctx.onSelect(null); return; }
    const range = sel.getRangeAt(0);
    const para = (range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement)?.closest('.para');
    if (!para || !this.host.contains(para)) { this.ctx.onSelect(null); return; }
    const pre = document.createRange(); pre.selectNodeContents(para); pre.setEnd(range.startContainer, range.startOffset);
    const start = pre.toString().length;
    let end;
    if (para.contains(range.endContainer)) { const p2 = document.createRange(); p2.selectNodeContents(para); p2.setEnd(range.endContainer, range.endOffset); end = p2.toString().length; }
    else end = para.textContent.length;
    // trim whitespace
    const full = para.textContent; let s = start, e = end;
    while (s < e && /\s/.test(full[s])) s++; while (e > s && /\s/.test(full[e - 1])) e--;
    if (e <= s) { this.ctx.onSelect(null); return; }
    this.ctx.onSelect({ page: this.page, para: +para.dataset.i, start: s, end: e, text: full.slice(s, e), rect: range.getBoundingClientRect() });
  }
  clearSelection() { getSelection().removeAllRanges(); }
  makeHighlight(sel, color) {
    // replace any overlapping highlight in the same paragraph
    return { id: uid(), page: sel.page, para: sel.para, start: sel.start, end: sel.end, text: sel.text, color, note: null, date: Date.now() };
  }
  overlaps(sel, h) { return h.page === sel.page && h.para === sel.para && h.start < sel.end && sel.start < h.end; }
  highlightRect(id) { const el = this.host.querySelector(`[data-id="${id}"]`); return el ? el.getBoundingClientRect() : null; }

  async search(q) {
    return sampleSearch(this.item, q).map(h => ({ snippet: h.snippet, chapter: h.chapter, label: `p.${h.page + 1}`, go: () => this.goPage(h.page) }));
  }

  applyTheme() {}
  applyTypo(t) {
    this.host.style.setProperty('--fs', t.fontSize + 'px');
    this.host.style.setProperty('--lh', (1.25 + t.lineSpacing / t.fontSize) + '');
    this.host.style.setProperty('--ff', FONT_STACKS[t.font]);
  }

  // read-along
  readChunks() {
    this.chunks = [...this.pageEl.querySelectorAll('.para')].map(el => ({ text: el.textContent, el }));
    return this.chunks;
  }
  focusChunk() {}
  setReading(i, p) {
    this.pageEl.querySelectorAll('.para.reading').forEach(el => { el.classList.remove('reading'); el.querySelector('.sweep')?.remove(); });
    if (i == null || p == null || !this.chunks || !this.chunks[i]) return;
    const el = this.chunks[i].el;
    el.classList.add('reading');
    let sw = el.querySelector('.sweep');
    if (!sw) { sw = document.createElement('span'); sw.className = 'sweep'; sw.innerHTML = '<i class="done"></i><i class="cur"></i><i class="cursor"></i>'; el.prepend(sw); }
    const h = el.offsetHeight, lh = parseFloat(getComputedStyle(el).lineHeight) || 28;
    const lines = Math.max(1, Math.round(h / lh)), cur = Math.min(Math.floor(p * lines), lines - 1), within = p * lines - cur, lineH = h / lines, w = el.offsetWidth;
    const [done, c, cursor] = sw.children;
    done.style.cssText = `top:0;left:0;width:100%;height:${lineH * cur}px`;
    c.style.cssText = `top:${lineH * cur}px;left:0;width:${w * within}px;height:${lineH}px`;
    cursor.style.cssText = `top:${lineH * cur + lineH * .06}px;left:${w * within - 1.5}px;height:${lineH * .88}px`;
  }
}

// =====================================================================================
//  PdfEngine — real PDFs via pdf.js
// =====================================================================================
export class PdfEngine {
  constructor(item, host, ctx) {
    this.item = item; this.host = host; this.ctx = ctx;
    this.page = Math.min(item.lastPage || 0, Math.max(item.pageCount - 1, 0));
    this.total = item.pageCount; this.pageEl = null; this.token = 0; this.texts = new Map();
  }
  async open() {
    const pdfjs = await loadPdfjs(); this.pdfjs = pdfjs;
    const rec = await db.get('blobs', this.item.id);
    if (!rec) throw new Error('This file is no longer stored on this device.');
    this.doc = await pdfjs.getDocument({ data: await rec.blob.arrayBuffer() }).promise;
    this.total = this.doc.numPages;
    this.host.classList.add('pdf-host');
    await this.render(0);
    this.bindInput();
    this._resize = () => { clearTimeout(this._rt); this._rt = setTimeout(() => this.render(0), 200); };
    window.addEventListener('resize', this._resize);
  }
  destroy() { window.removeEventListener('resize', this._resize); document.removeEventListener('selectionchange', this._sel); try { this.doc.destroy(); } catch { /* */ } this.host.innerHTML = ''; }

  get fraction() { return this.total > 1 ? this.page / (this.total - 1) : 0; }
  get pageLabel() { return `Page ${this.page + 1} of ${this.total}`; }
  get chapterTitle() { let t = ''; for (const c of this.item.chapters) if (c.start <= this.page) t = c.title; return t || this.item.title; }
  bookmarkKey() { return this.page; }
  goKey(k) { this.goPage(k); }
  toc() { return this.item.chapters.map(c => ({ title: c.title, label: String(c.start + 1), go: () => this.goPage(c.start) })); }
  chapterMarks() { return this.item.chapters.slice(1).map(c => c.start / Math.max(this.total - 1, 1)); }
  next() { this.goPage(this.page + 1); }
  prev() { this.goPage(this.page - 1); }
  seekFraction(f) { this.goPage(Math.round(f * (this.total - 1)), false); }
  async goPage(p, animate = true) {
    p = clamp(p, 0, this.total - 1);
    if (p === this.page) return;
    const dir = animate ? Math.sign(p - this.page) : 0;
    this.page = p; await this.render(dir);
  }

  async render(dir) {
    const my = ++this.token;
    const pageNo = this.page;
    const page = await this.doc.getPage(pageNo + 1);
    const hostW = this.host.clientWidth, hostH = this.host.clientHeight;
    const base = page.getViewport({ scale: 1 });
    const scale = Math.max(.2, Math.min((hostW - 32) / base.width, (hostH - 210) / base.height));
    const vp = page.getViewport({ scale });
    const dpr = Math.min(devicePixelRatio || 1, 2.5);

    const el = document.createElement('div'); el.className = 'pdf-stage';
    const pg = document.createElement('div'); pg.className = 'pdf-page';
    pg.style.width = vp.width + 'px'; pg.style.height = vp.height + 'px';
    pg.style.setProperty('--scale-factor', vp.scale); pg.style.setProperty('--total-scale-factor', vp.scale);
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(vp.width * dpr); canvas.height = Math.floor(vp.height * dpr);
    canvas.style.width = vp.width + 'px'; canvas.style.height = vp.height + 'px';
    const hl = document.createElement('div'); hl.className = 'hl-layer';
    const tl = document.createElement('div'); tl.className = 'textLayer';
    pg.append(canvas, hl, tl); el.appendChild(pg);

    await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null }).promise;
    if (my !== this.token) return;
    try {
      const layer = new this.pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container: tl, viewport: vp });
      await layer.render();
    } catch (e) { console.warn('text layer', e); }
    if (my !== this.token) return;

    slide(this.host, this.pageEl, el, dir);
    this.pageEl = el; this.pg = pg; this.hlLayer = hl; this.pgW = vp.width; this.pgH = vp.height;
    this.renderHighlights();
    this.ctx.onRelocate();
  }

  renderHighlights() {
    if (!this.hlLayer) return;
    this.hlLayer.innerHTML = '';
    for (const h of this.ctx.getHighlights().filter(x => x.page === this.page)) {
      for (const [x, y, w, hh] of h.rects) {
        const d = document.createElement('div'); d.className = 'pdf-hl';
        d.style.cssText = `left:${x * 100}%;top:${y * 100}%;width:${w * 100}%;height:${hh * 100}%;background:${HL_COLORS[h.color]}`;
        this.hlLayer.appendChild(d);
      }
      if (h.note) {
        const [x, y, w] = h.rects[0]; const b = document.createElement('div'); b.className = 'pdf-note';
        b.style.cssText = `left:${(x + w) * 100}%;top:${y * 100}%;background:${HL_COLORS[h.color]}`; b.textContent = '✎'; this.hlLayer.appendChild(b);
      }
    }
  }

  bindInput() {
    const host = this.host; let sx, sy, st, moved;
    host.addEventListener('pointerdown', e => { sx = e.clientX; sy = e.clientY; st = Date.now(); moved = false; });
    host.addEventListener('pointermove', e => { if (Math.hypot(e.clientX - sx, e.clientY - sy) > 10) moved = true; });
    host.addEventListener('pointerup', e => {
      const dx = e.clientX - sx, dy = e.clientY - sy; const selecting = !getSelection().isCollapsed;
      if (e.pointerType !== 'mouse' && Math.abs(dx) > 70 && Math.abs(dy) < Math.abs(dx) * .6 && !selecting) { dx < 0 ? this.next() : this.prev(); return; }
      if (!moved && Date.now() - st < 380 && !selecting) {
        // did the tap land on a highlight?
        if (this.pg) {
          const r = this.pg.getBoundingClientRect(); const fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
          const hit = this.ctx.getHighlights().find(h => h.page === this.page && h.rects.some(([x, y, w, hh]) => fx >= x && fx <= x + w && fy >= y && fy <= y + hh));
          if (hit) { this.ctx.onHighlightTap(hit.id, { left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY, width: 0, height: 0 }); return; }
        }
        const r = host.getBoundingClientRect(); this.ctx.onTap((e.clientX - r.left) / r.width);
      }
    });
    let t; this._sel = () => { clearTimeout(t); t = setTimeout(() => this.readSelection(), 180); };
    document.addEventListener('selectionchange', this._sel);
  }
  readSelection() {
    const sel = getSelection();
    if (!sel.rangeCount || sel.isCollapsed || !this.pg) { this.ctx.onSelect(null); return; }
    const range = sel.getRangeAt(0);
    if (!this.pg.contains(range.commonAncestorContainer)) { this.ctx.onSelect(null); return; }
    const box = this.pg.getBoundingClientRect();
    const rects = [...range.getClientRects()].filter(r => r.width > 1 && r.height > 1)
      .map(r => [(r.left - box.left) / box.width, (r.top - box.top) / box.height, r.width / box.width, r.height / box.height]);
    if (!rects.length) { this.ctx.onSelect(null); return; }
    this.ctx.onSelect({ page: this.page, rects, text: sel.toString().trim(), rect: range.getBoundingClientRect() });
  }
  clearSelection() { getSelection().removeAllRanges(); }
  makeHighlight(sel, color) { return { id: uid(), page: sel.page, rects: sel.rects, text: sel.text, color, note: null, date: Date.now() }; }
  overlaps() { return false; }
  highlightRect(id) {
    const h = this.ctx.getHighlights().find(x => x.id === id); if (!h || !this.pg || h.page !== this.page) return null;
    const b = this.pg.getBoundingClientRect(); const [x, y, w, hh] = h.rects[0];
    return { left: b.left + x * b.width, right: b.left + (x + w) * b.width, top: b.top + y * b.height, bottom: b.top + (y + hh) * b.height, width: w * b.width, height: hh * b.height };
  }

  async pageText(i) {
    if (this.texts.has(i)) return this.texts.get(i);
    const page = await this.doc.getPage(i + 1); const tc = await page.getTextContent();
    const t = tc.items.map(x => x.str).join(' ').replace(/\s+/g, ' ').trim(); this.texts.set(i, t); return t;
  }
  async search(q) {
    const needle = q.trim().toLowerCase(); if (needle.length < 2) return [];
    const out = [];
    for (let i = 0; i < this.total && out.length < 40; i++) {
      const t = await this.pageText(i); const k = t.toLowerCase().indexOf(needle);
      if (k >= 0) out.push({ snippet: '…' + t.slice(Math.max(0, k - 50), k + needle.length + 70) + '…', chapter: '', label: `p.${i + 1}`, go: () => this.goPage(i) });
    }
    return out;
  }
  applyTheme(theme) { this.host.dataset.rtheme = theme; }
  applyTypo() {}
  async readChunks() {
    const t = await this.pageText(this.page);
    const parts = t.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) || [t]; const chunks = []; let cur = '';
    for (const p of parts) { if ((cur + p).length > 320 && cur) { chunks.push({ text: cur.trim() }); cur = p; } else cur += p; }
    if (cur.trim()) chunks.push({ text: cur.trim() });
    this.chunks = chunks; return chunks;
  }
  focusChunk() {} setReading() {}
}

// =====================================================================================
//  EpubEngine — real EPUBs via epub.js
// =====================================================================================
export class EpubEngine {
  constructor(item, host, ctx) { this.item = item; this.host = host; this.ctx = ctx; this.total = Math.max(item.pageCount, 1); this.pct = item.progress || 0; this.titleNow = ''; this.ready = false; }

  async open() {
    const ePub = await loadEpub();
    const rec = await db.get('blobs', this.item.id);
    if (!rec) throw new Error('This file is no longer stored on this device.');
    this.book = ePub(await rec.blob.arrayBuffer());
    this.host.classList.add('epub-host');
    this.view = document.createElement('div'); this.view.className = 'epub-view'; this.host.appendChild(this.view);
    this.rendition = this.book.renderTo(this.view, { width: '100%', height: '100%', flow: 'paginated', spread: 'auto', minSpreadWidth: 1000, allowScriptedContent: false });
    this.rendition.on('relocated', loc => this.onLoc(loc));
    this.rendition.on('click', e => { if (getSelection && !e.view.getSelection().isCollapsed) return; this.ctx.onTap(.5); });
    this.rendition.on('keyup', e => { if (e.key === 'ArrowRight') this.next(); if (e.key === 'ArrowLeft') this.prev(); });
    this.rendition.on('selected', (cfi, contents) => this.onSelected(cfi, contents));
    this.rendition.on('rendered', () => this.renderHighlights());
    this.applyTheme(this.ctx.getTheme()); this.applyTypo(this.ctx.getTypo());
    await this.rendition.display(this.item.lastCfi || undefined);
    this.book.ready.then(() => this.book.locations.generate(1200)).then(() => {
      this.ready = true; this.total = this.book.locations.length() || this.total; this.ctx.onRelocate();
    }).catch(() => {});
    this.tocItems = ((await this.book.loaded.navigation).toc || []);
  }
  destroy() { try { this.rendition.destroy(); this.book.destroy(); } catch { /* */ } this.host.innerHTML = ''; }

  onLoc(loc) {
    this.cfi = loc.start.cfi;
    this.pct = this.ready ? this.book.locations.percentageFromCfi(this.cfi) : (loc.start.index || 0) / Math.max(this.book.spine.length - 1, 1);
    this.pageNo = this.ready ? this.book.locations.locationFromCfi(this.cfi) : null;
    const sec = this.book.spine.get(this.cfi); this._href = sec && sec.href;
    this.titleNow = this.chapterFor(this._href);
    this.ctx.onRelocate({ cfi: this.cfi });
  }
  chapterFor(href) {
    if (!href) return '';
    let t = '';
    const walk = list => { for (const it of list) { if ((it.href || '').split('#')[0] === href.split('#')[0] || href.endsWith((it.href || '').split('#')[0])) t = it.label.trim(); if (it.subitems) walk(it.subitems); } };
    walk(this.tocItems || []); return t;
  }
  get fraction() { return this.pct || 0; }
  get pageLabel() { return this.ready && this.pageNo != null ? `Page ${this.pageNo + 1} of ${this.total}` : `${Math.round(this.fraction * 100)}% · calculating pages…`; }
  get chapterTitle() { return this.titleNow || this.item.title; }
  bookmarkKey() { return this.cfi; }
  goKey(k) { this.rendition.display(k); }
  next() { this.rendition.next(); }
  prev() { this.rendition.prev(); }
  seekFraction(f) {
    if (this.ready) this.rendition.display(this.book.locations.cfiFromPercentage(clamp(f, 0, .999)));
    else { const s = this.book.spine.get(Math.round(f * (this.book.spine.length - 1))); s && this.rendition.display(s.href); }
  }
  toc() {
    const out = []; const walk = (list, d) => list.forEach(it => { out.push({ title: it.label.trim(), depth: d, label: '', go: () => this.rendition.display(it.href) }); if (it.subitems) walk(it.subitems, d + 1); });
    walk(this.tocItems || [], 0); return out;
  }
  chapterMarks() {
    const n = Math.max(this.book.spine.length - 1, 1);
    return (this.tocItems || []).map(it => { const s = this.book.spine.get(it.href); return s ? s.index / n : null; }).filter(x => x != null && x > 0);
  }

  async search(q) {
    const needle = q.trim().toLowerCase(); if (needle.length < 2) return [];
    const out = [];
    for (const sec of this.book.spine.spineItems) {
      if (out.length >= 40) break;
      try {
        await sec.load(this.book.load.bind(this.book));
        const text = (sec.document.body.textContent || '').replace(/\s+/g, ' ');
        let from = 0, k;
        while ((k = text.toLowerCase().indexOf(needle, from)) >= 0 && out.length < 40) {
          out.push({ snippet: '…' + text.slice(Math.max(0, k - 50), k + needle.length + 70) + '…', chapter: this.chapterFor(sec.href), label: '', go: () => this.rendition.display(sec.href) });
          from = k + needle.length + 200;
        }
        sec.unload();
      } catch { /* skip unreadable section */ }
    }
    return out;
  }

  applyTheme(theme) {
    const t = THEMES[theme]; if (!this.rendition) return;
    this.rendition.themes.override('color', t.fg); this.rendition.themes.override('background', t.bg);
    this.rendition.themes.default({ 'a': { color: 'inherit' }, '::selection': { background: 'rgba(91,108,249,.3)' } });
    this.host.style.background = t.bg;
  }
  applyTypo(t) {
    if (!this.rendition) return;
    this.rendition.themes.fontSize(t.fontSize + 'px'); this.rendition.themes.font(FONT_STACKS[t.font]);
    this.rendition.themes.override('line-height', String(1.25 + t.lineSpacing / t.fontSize));
  }

  // highlights
  onSelected(cfi, contents) {
    const range = this.rendition.getRange(cfi); if (!range) return;
    const frame = contents.document.defaultView.frameElement, fr = frame.getBoundingClientRect(), rr = range.getBoundingClientRect();
    const vw = this.view.clientWidth || fr.width;
    const left = fr.left + (rr.left % vw), top = fr.top + rr.top;
    this._selContents = contents;
    this.ctx.onSelect({ cfi, text: range.toString().trim(), rect: { left, right: left + rr.width, top, bottom: top + rr.height, width: rr.width, height: rr.height } });
  }
  clearSelection() { try { this._selContents && this._selContents.document.defaultView.getSelection().removeAllRanges(); } catch { /* */ } }
  makeHighlight(sel, color) { return { id: uid(), cfi: sel.cfi, text: sel.text, color, note: null, date: Date.now() }; }
  overlaps(sel, h) { return h.cfi === sel.cfi; }
  highlightRect() { return null; }
  removeHighlight(h) { try { this.rendition.annotations.remove(h.cfi, 'highlight'); } catch { /* */ } }
  renderHighlights() {
    if (!this.rendition) return;
    for (const h of this.ctx.getHighlights()) {
      try { this.rendition.annotations.remove(h.cfi, 'highlight'); } catch { /* */ }
      this.rendition.annotations.highlight(h.cfi, { id: h.id }, e => { const r = e.target.getBoundingClientRect(); this.ctx.onHighlightTap(h.id, r); }, 'pm-hl', { fill: HL_COLORS[h.color], 'fill-opacity': '0.5', 'mix-blend-mode': 'multiply' });
    }
  }

  // read-along: read the current section from the first paragraph on (or after) the visible page
  readChunks() {
    const c = this.rendition.getContents()[0]; if (!c) return [];
    const vw = this.view.clientWidth || 800;
    const els = [...c.document.body.querySelectorAll('p, li, h1, h2, h3, blockquote')].filter(e => e.textContent.trim().length > 1);
    const pageIdx = Math.floor(((this.view.firstElementChild?.scrollLeft ?? this.view.scrollLeft ?? 0)) / vw);
    let first = els.findIndex(e => Math.floor(e.getBoundingClientRect().left / vw) >= pageIdx);
    if (first < 0) first = 0;
    this.chunks = els.slice(first).map(el => ({ text: el.textContent.replace(/\s+/g, ' ').trim(), el, doc: c })); return this.chunks;
  }
  focusChunk(i) {
    const ch = this.chunks && this.chunks[i]; if (!ch) return;
    try { const cfi = ch.doc.cfiFromNode(ch.el); this.rendition.display(cfi); } catch { /* */ }
  }
  setReading(i, p) {
    (this.chunks || []).forEach(c => { c.el.style.background = ''; c.el.style.borderRadius = ''; });
    if (i == null || !this.chunks[i]) return;
    const el = this.chunks[i].el; el.style.borderRadius = '6px';
    el.style.background = `linear-gradient(90deg, rgba(91,108,249,.22) ${(p || 0) * 100}%, rgba(91,108,249,.07) ${(p || 0) * 100}%)`;
  }
}
