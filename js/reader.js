import { loadAnnots, saveAnnots, recordProgress, patchItem, S, itemById } from './store.js';
import { SampleEngine, PdfEngine, EpubEngine, THEMES } from './engines.js';
import { HL_COLORS } from './mock.js';
import { db } from './db.js';
import { icon } from './icons.js';
import { $, $$, esc, clamp, debounce, openPopover, closePopover, toast } from './ui.js';

const DEFAULT_PREFS = { theme: null, font: 'serif', fontSize: 20, lineSpacing: 9 };

export async function mount(layer, item, { onClose }) {
  const r = new Reader(layer, item, onClose);
  await r.init();
  return { destroy: () => r.destroy() };
}

class Reader {
  constructor(layer, item, onClose) {
    this.layer = layer; this.item = item; this.onClose = onClose;
    this.sel = null; this.hud = true; this.player = null; this.companion = null; this.noteFor = null;
  }

  async init() {
    this.prefs = Object.assign({}, DEFAULT_PREFS, await db.kvGet('reader-prefs', {}));
    if (!this.prefs.theme) this.prefs.theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
    this.annots = await loadAnnots(this.item);
    this.saveAnnots = debounce(() => saveAnnots(this.annots), 250);
    this.savePrefs = debounce(() => db.kvSet('reader-prefs', this.prefs), 250);
    this.saveProgress = debounce(() => this.persistProgress(), 600);

    this.layer.innerHTML = this.template();
    this.root = this.layer.firstElementChild;
    this.stage = $('.r-stage', this.root);
    this.root.dataset.rtheme = this.prefs.theme;
    this.bind();

    const ctx = {
      getHighlights: () => this.annots.highlights, getTheme: () => this.prefs.theme, getTypo: () => this.prefs,
      onRelocate: info => this.onRelocate(info), onTap: f => this.onTap(f),
      onSelect: s => this.onSelect(s), onHighlightTap: (id, rect) => this.showNote(id, rect)
    };
    const Eng = this.item.source !== 'file' ? SampleEngine : this.item.format === 'pdf' ? PdfEngine : EpubEngine;
    this.engine = new Eng(this.item, this.stage, ctx);
    this.engine.applyTheme(this.prefs.theme); this.engine.applyTypo(this.prefs);
    this.root.classList.toggle('fixed-layout', this.item.format === 'pdf');
    this.root.classList.toggle('is-epub', this.item.format === 'epub' && this.item.source === 'file');
    try { await this.engine.open(); }
    catch (e) {
      console.error(e);
      this.stage.innerHTML = `<div class="r-error">${icon('info', 34)}<h3>Couldn’t open this file</h3><p>${esc(e.message || String(e))}</p></div>`;
    }
    this.onRelocate();
    document.addEventListener('keydown', this._key = e => this.onKey(e));
  }

  destroy() {
    document.removeEventListener('keydown', this._key);
    this.player && this.player.stop();
    this.persistProgress(); this.saveAnnots.flush(); this.savePrefs.flush();
    this.companion && this.companion.destroy && this.companion.destroy();
    this.engine && this.engine.destroy();
    closePopover();
  }

  template() {
    const it = this.item;
    return `<div class="reader" data-rtheme="light">
      <div class="r-main">
        <div class="r-stage"></div>
        <div class="edge edge-l" data-r="prev"></div><div class="edge edge-r" data-r="next"></div>
        <div class="hud-top">
          <div class="pill glass-pill"><button class="icon-btn" data-r="back" aria-label="Back to library">${icon('chevron-left', 22)}</button>
            <button class="icon-btn" data-r="toc" aria-label="Table of contents">${icon('list', 21)}</button></div>
          <div class="titlepill glass-pill"><b>${esc(it.title)}</b><small id="r-chap"></small></div>
          <div class="pill glass-pill">
            <button class="icon-btn" data-r="search" aria-label="Search in book">${icon('search', 20)}</button>
            <button class="icon-btn" data-r="listen" aria-label="Read along">${icon('headphones', 21)}</button>
            <button class="icon-btn" data-r="bookmark" aria-label="Bookmark">${icon('bookmark', 20)}</button>
            <button class="icon-btn" data-r="split" aria-label="Notes side by side">${icon('columns', 20)}</button>
            <button class="icon-btn" data-r="aa" aria-label="Typography and theme">${icon('type', 21)}</button>
          </div>
        </div>
        <div class="search-panel glass-card lift hidden" id="r-search"></div>
        <div class="hud-bottom">
          <div class="player glass-pill lift hidden" id="r-player"></div>
          <div class="scrub glass-card lift" id="r-scrub">
            <div class="srow"><button class="icon-btn sm" data-r="prevchap" aria-label="Previous chapter">${icon('skip-back', 16)}</button>
              <div class="slabel"><small id="s-chap"></small><b id="s-label"></b></div>
              <button class="icon-btn sm" data-r="nextchap" aria-label="Next chapter">${icon('skip-fwd', 16)}</button></div>
            <div class="track" id="r-track"><div class="rail"></div><div class="fill"></div><div class="marks"></div><div class="thumb"></div><div class="bubble glass-card"></div></div>
          </div>
        </div>
        <div class="sel-pill glass-pill lift hidden" id="r-sel"></div>
        <div class="note-card glass-card hidden" id="r-note"></div>
      </div>
      <aside class="companion hidden" id="r-companion"></aside>
    </div>`;
  }

  // ------------------------------------------------------------ event wiring
  bind() {
    this.root.addEventListener('click', e => {
      const b = e.target.closest('[data-r]'); if (!b) return;
      const a = b.dataset.r;
      if (!['toc', 'aa'].includes(a)) closePopover();
      ({
        back: () => this.onClose(), prev: () => this.engine.prev(), next: () => this.engine.next(),
        toc: () => this.openTOC(b), aa: () => this.openTypography(b), search: () => this.toggleSearch(),
        listen: () => this.toggleListen(), bookmark: () => this.toggleBookmark(), split: () => this.toggleCompanion(),
        prevchap: () => this.jumpChapter(-1), nextchap: () => this.jumpChapter(1)
      }[a] || (() => {}))();
    });
    this.bindScrubber();
    this.bindSelectionPill();
  }

  onKey(e) {
    if (e.target.matches?.('input, textarea, [contenteditable]')) return;
    if (e.key === 'ArrowRight') this.engine.next();
    else if (e.key === 'ArrowLeft') this.engine.prev();
    else if (e.key === 'Escape') { if (this.noteFor) this.commitNote(); else if (!$('#r-search', this.root).classList.contains('hidden')) this.toggleSearch(); else closePopover(); }
  }

  onTap(frac) {
    if (this.noteFor) { this.commitNote(); return; }
    if (this.sel) { this.engine.clearSelection(); this.hidePill(); return; }
    closePopover();
    if (this.item.format !== 'epub' || this.item.source !== 'file') {
      if (frac < .14) return this.engine.prev();
      if (frac > .86) return this.engine.next();
    }
    this.toggleHUD();
  }

  toggleHUD(force) {
    this.hud = force ?? !this.hud;
    this.root.classList.toggle('hud-off', !this.hud);
    if (!this.hud) { closePopover(); $('#r-search', this.root).classList.add('hidden'); }
  }

  // ------------------------------------------------------------ relocation, scrubber, bookmarks
  onRelocate() {
    if (!this.engine) return;
    $('#r-chap', this.root).textContent = this.engine.chapterTitle || '';
    $('#s-chap', this.root).textContent = this.engine.chapterTitle || '';
    $('#s-label', this.root).textContent = this.engine.pageLabel;
    if (!this.scrubbing) this.paintTrack(this.engine.fraction);
    const marks = $('.marks', this.root);
    if (marks && !marks.dataset.done) { marks.innerHTML = this.engine.chapterMarks().map(f => `<i style="left:${f * 100}%"></i>`).join(''); if (this.engine.chapterMarks().length) marks.dataset.done = '1'; }
    $('[data-r="bookmark"]', this.root).classList.toggle('active', this.isBookmarked());
    $('[data-r="bookmark"]', this.root).innerHTML = icon('bookmark', 20).replace('fill="none"', this.isBookmarked() ? 'fill="currentColor"' : 'fill="none"');
    this.saveProgress();
    this.hidePill();
    if (this.player) this.player.onPageChange();
  }

  persistProgress() {
    const e = this.engine; if (!e) return;
    const total = e.total || 1;
    const page = e.pageNo != null ? e.pageNo : Math.round(e.fraction * (total - 1));
    const extra = e.cfi ? { lastCfi: e.cfi } : {};
    if (this.item.format === 'epub' && this.item.source === 'file' && e.ready && total !== this.item.pageCount) { extra.pageCount = total; this.item.pageCount = total; }
    recordProgress(this.item.id, page, total, extra);
    if (this.item.format === 'epub' && this.item.source === 'file') patchItem(this.item.id, { progress: e.fraction }, { silent: true });
  }

  paintTrack(f) {
    const t = $('#r-track', this.root);
    t.style.setProperty('--f', clamp(f, 0, 1));
  }

  bindScrubber() {
    const track = $('#r-track', this.root);
    const bubble = $('.bubble', track);
    let last = 0;
    const apply = (e, commit) => {
      const r = track.getBoundingClientRect();
      const f = clamp((e.clientX - r.left) / r.width, 0, 1);
      this.paintTrack(f);
      const e0 = this.engine;
      bubble.textContent = e0.total > 1 && !(e0 instanceof EpubEngine) ? `Page ${Math.round(f * (e0.total - 1)) + 1}` : `${Math.round(f * 100)}%`;
      const live = !(e0 instanceof EpubEngine);
      const now = performance.now();
      if (commit || (live && now - last > 90)) { last = now; e0.seekFraction(f); }
    };
    track.addEventListener('pointerdown', e => { this.scrubbing = true; cap(track, e.pointerId); track.classList.add('drag'); apply(e, false); });
    track.addEventListener('pointermove', e => { if (this.scrubbing) apply(e, false); });
    const end = e => { if (!this.scrubbing) return; apply(e, true); this.scrubbing = false; track.classList.remove('drag'); };
    track.addEventListener('pointerup', end); track.addEventListener('pointercancel', end);
  }

  jumpChapter(dir) {
    const toc = this.engine.toc(); if (!toc.length) return;
    const f = this.engine.fraction; const marks = [0, ...this.engine.chapterMarks()];
    let idx = 0; marks.forEach((m, i) => { if (m <= f + 1e-6) idx = i; });
    const t = toc[clamp(idx + dir, 0, toc.length - 1)]; t && t.go();
  }

  isBookmarked() {
    const f = this.engine.fraction, tol = .5 / Math.max(this.engine.total, 2);
    return this.annots.bookmarks.some(b => Math.abs(b.fraction - f) <= tol + 1e-9);
  }
  toggleBookmark() {
    const f = this.engine.fraction, tol = .5 / Math.max(this.engine.total, 2);
    const ex = this.annots.bookmarks.filter(b => Math.abs(b.fraction - f) <= tol + 1e-9);
    if (ex.length) this.annots.bookmarks = this.annots.bookmarks.filter(b => !ex.includes(b));
    else this.annots.bookmarks.push({ key: this.engine.bookmarkKey(), fraction: f, label: this.engine.pageLabel.replace(/ of .*/, ''), chapter: this.engine.chapterTitle, date: Date.now() });
    this.saveAnnots(); this.onRelocate();
    toast(ex.length ? 'Bookmark removed' : 'Bookmarked');
  }

  // ------------------------------------------------------------ themes / typography
  setTheme(t) {
    this.prefs.theme = t; this.root.dataset.rtheme = t; this.engine.applyTheme(t); this.savePrefs();
  }

  openTypography(anchor) {
    const render = () => `<div class="typo">
      <div class="themes">${['light', 'sepia', 'dark'].map(t => `<button class="theme-opt ${this.prefs.theme === t ? 'on' : ''}" data-theme="${t}">
        <span style="background:${THEMES[t].bg};color:${THEMES[t].fg}">Aa</span><small>${t[0].toUpperCase() + t.slice(1)}</small></button>`).join('')}</div>
      <div class="typo-body ${this.item.format === 'pdf' ? 'disabled' : ''}">
        <div class="slide"><span style="font-size:13px">A</span><input type="range" min="14" max="34" step="1" value="${this.prefs.fontSize}" data-k="fontSize"><span style="font-size:22px">A</span></div>
        <div class="slide">${icon('list', 18)}<input type="range" min="2" max="22" step="1" value="${this.prefs.lineSpacing}" data-k="lineSpacing">${icon('menu', 18)}</div>
        <div class="fonts">${[['serif', 'New York'], ['sans', 'SF Pro'], ['rounded', 'SF Rounded'], ['mono', 'SF Mono']].map(([k, l]) =>
          `<button class="font-opt ${this.prefs.font === k ? 'on' : ''}" data-font="${k}" style="font-family:var(--ff-${k})">${l}</button>`).join('')}</div>
      </div>
      ${this.item.format === 'pdf' ? `<div class="typo-note">${icon('info', 15)}<span>PDFs keep their original layout — only the page theme applies.</span></div>` : ''}</div>`;
    const pop = openPopover(anchor, render(), { parent: this.root, width: 340, align: 'end' });
    pop.classList.add('r-pop');
    const refresh = () => { const sc = pop.scrollTop; pop.innerHTML = render(); pop.scrollTop = sc; };
    pop.addEventListener('click', e => {
      const t = e.target.closest('[data-theme]'); if (t) { this.setTheme(t.dataset.theme); refresh(); }
      const f = e.target.closest('[data-font]'); if (f) { this.prefs.font = f.dataset.font; this.engine.applyTypo(this.prefs); this.savePrefs(); refresh(); }
    });
    pop.addEventListener('input', e => {
      const k = e.target.dataset.k; if (!k) return;
      this.prefs[k] = +e.target.value; this.engine.applyTypo(this.prefs); this.savePrefs();
    });
    anchor.dataset.popoverAnchor = '1';
  }

  // ------------------------------------------------------------ TOC / highlights / bookmarks
  openTOC(anchor) {
    let tab = 'contents';
    const body = () => {
      if (tab === 'contents') {
        const toc = this.engine.toc();
        const f = this.engine.fraction; const marks = [0, ...this.engine.chapterMarks()]; let cur = 0; marks.forEach((m, i) => { if (m <= f + 1e-6) cur = i; });
        return toc.length ? toc.map((t, i) => `<button class="toc-row ${i === cur ? 'cur' : ''}" data-i="${i}" style="padding-left:${16 + (t.depth || 0) * 18}px"><span class="n">${i + 1}</span><span class="t">${esc(t.title)}</span><span class="p">${esc(t.label || '')}</span></button>`).join('')
          : `<div class="toc-empty"><b>No table of contents</b>This document doesn’t include one. Use the page slider to navigate.</div>`;
      }
      if (tab === 'highlights') {
        const hs = this.annots.highlights.slice().sort((a, b) => (a.page ?? 0) - (b.page ?? 0) || a.date - b.date);
        return hs.length ? hs.map(h => `<div class="hl-row" data-h="${h.id}"><i style="background:${HL_COLORS[h.color]}"></i><div><p>${esc(h.text.length > 160 ? h.text.slice(0, 160) + '…' : h.text)}</p>${h.note ? `<div class="hn">${icon('note', 13)} ${esc(h.note)}</div>` : ''}${h.page != null ? `<small>Page ${h.page + 1}</small>` : ''}</div>
          <button class="icon-btn sm" data-del="${h.id}" aria-label="Delete highlight">${icon('trash', 15)}</button></div>`).join('')
          : `<div class="toc-empty"><b>No highlights yet</b>Select some text to highlight it.</div>`;
      }
      const bs = this.annots.bookmarks.slice().sort((a, b) => a.fraction - b.fraction);
      return bs.length ? bs.map((b, i) => `<button class="toc-row" data-b="${i}"><span class="n">${icon('bookmark', 15)}</span><span class="t">${esc(b.label)}<small style="display:block;color:var(--text-2)">${esc(b.chapter || '')}</small></span></button>`).join('')
        : `<div class="toc-empty"><b>No bookmarks</b>Tap the bookmark icon to save a page.</div>`;
    };
    const render = () => `<div class="toc"><div class="segmented" style="display:flex">${['contents', 'highlights', 'bookmarks'].map(t => `<button style="flex:1;justify-content:center" class="${tab === t ? 'on' : ''}" data-tab="${t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div><div class="toc-list">${body()}</div></div>`;
    const pop = openPopover(anchor, render(), { parent: this.root, width: 380, align: 'start' });
    pop.classList.add('r-pop');
    const rerender = () => { pop.innerHTML = render(); const cur = pop.querySelector('.cur'); cur && cur.scrollIntoView({ block: 'center' }); };
    rerender();
    pop.addEventListener('click', e => {
      const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; rerender(); return; }
      const del = e.target.closest('[data-del]'); if (del) { this.removeHighlight(del.dataset.del); rerender(); return; }
      const row = e.target.closest('.toc-row[data-i]'); if (row) { this.engine.toc()[+row.dataset.i].go(); closePopover(); return; }
      const hl = e.target.closest('.hl-row'); if (hl) { const h = this.annots.highlights.find(x => x.id === hl.dataset.h); if (h) { this.goToHighlight(h); closePopover(); } return; }
      const bk = e.target.closest('[data-b]'); if (bk) { const b = this.annots.bookmarks.slice().sort((a, c) => a.fraction - c.fraction)[+bk.dataset.b]; this.engine.goKey(b.key); closePopover(); }
    });
    anchor.dataset.popoverAnchor = '1';
  }
  goToHighlight(h) { if (h.cfi) this.engine.goKey(h.cfi); else if (h.page != null) this.engine.goKey(h.page); }

  // ------------------------------------------------------------ search
  toggleSearch() {
    const panel = $('#r-search', this.root);
    const show = panel.classList.contains('hidden');
    panel.classList.toggle('hidden', !show);
    if (!show) return;
    panel.innerHTML = `<div class="sp-in">${icon('search', 18)}<input type="search" placeholder="Search in book" autocomplete="off" autocapitalize="off" spellcheck="false"><button class="btn" data-x>Done</button></div><div class="sp-res"></div>`;
    const input = $('input', panel), res = $('.sp-res', panel);
    input.focus();
    let token = 0;
    const run = debounce(async () => {
      const q = input.value.trim(); const my = ++token;
      if (q.length < 2) { res.innerHTML = ''; return; }
      res.innerHTML = `<div class="sp-none">Searching…</div>`;
      const hits = await this.engine.search(q);
      if (my !== token) return;
      const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig');
      res.innerHTML = hits.length ? hits.map((h, i) => `<button class="sp-hit" data-i="${i}"><span class="l">${esc(h.label)}</span><span><span class="s">${esc(h.snippet).replace(re, m => `<mark>${m}</mark>`)}</span>${h.chapter ? `<small>${esc(h.chapter)}</small>` : ''}</span></button>`).join('') : `<div class="sp-none">No results for “${esc(q)}”</div>`;
      res._hits = hits;
    }, 260);
    input.addEventListener('input', run);
    panel.addEventListener('click', e => {
      if (e.target.closest('[data-x]')) { panel.classList.add('hidden'); return; }
      const h = e.target.closest('.sp-hit'); if (h) { res._hits[+h.dataset.i].go(); panel.classList.add('hidden'); }
    });
  }

  // ------------------------------------------------------------ selection pill, highlights, notes
  onSelect(s) {
    if (!s || !s.text) { this.sel = null; this.hidePill(); return; }
    this.sel = s; this.showPill(s.rect);
  }

  bindSelectionPill() {
    const pill = $('#r-sel', this.root);
    const hl = h => this.annots.highlights.find(x => this.sel && this.engine.overlaps(this.sel, x));
    pill.addEventListener('pointerdown', e => e.preventDefault());   // keep the text selection alive
    pill.addEventListener('click', e => {
      const c = e.target.closest('[data-c]');
      if (c) { this.applyColor(c.dataset.c); return; }
      if (e.target.closest('[data-note]')) { this.addNote(); return; }
      if (e.target.closest('[data-copy]')) { navigator.clipboard?.writeText(this.sel.text); toast('Copied'); this.engine.clearSelection(); this.hidePill(); return; }
      if (e.target.closest('[data-rm]')) { const h = hl(); if (h) this.removeHighlight(h.id); this.engine.clearSelection(); this.hidePill(); }
    });
  }

  showPill(rect) {
    const pill = $('#r-sel', this.root);
    const ex = this.annots.highlights.find(h => this.engine.overlaps(this.sel, h));
    pill.innerHTML = `${Object.entries(HL_COLORS).map(([k, c]) => `<button class="dot ${ex && ex.color === k ? 'on' : ''}" data-c="${k}" style="background:${c}" aria-label="${k} highlight">${ex && ex.color === k ? icon('check', 14) : ''}</button>`).join('')}
      ${ex ? `<button class="icon-btn sm" data-rm aria-label="Remove highlight">${icon('x', 16)}</button>` : ''}<span class="sep"></span>
      <button class="btn" data-note>${icon('note', 17)}Add Note</button><button class="btn" data-copy>${icon('copy', 17)}Copy</button>`;
    pill.classList.remove('hidden');
    const pw = pill.offsetWidth, ph = pill.offsetHeight, rr = this.root.getBoundingClientRect();
    const rx = (rect.left + rect.right) / 2 - rr.left;
    let y = rect.top - rr.top - ph - 14;
    if (y < 96) y = rect.bottom - rr.top + 14;
    pill.style.left = clamp(rx - pw / 2, 12, rr.width - pw - 12) + 'px';
    pill.style.top = clamp(y, 12, rr.height - ph - 130) + 'px';
    pill.classList.remove('pop'); void pill.offsetWidth; pill.classList.add('pop');
  }
  hidePill() { const p = $('#r-sel', this.root); p && p.classList.add('hidden'); }

  applyColor(color) {
    const sel = this.sel; if (!sel) return null;
    const ov = this.annots.highlights.filter(h => this.engine.overlaps(sel, h));
    const rec = this.engine.makeHighlight(sel, color);
    if (ov.length) { rec.note = (ov.find(o => o.note) || {}).note || null; ov.forEach(o => this.engine.removeHighlight && this.engine.removeHighlight(o)); this.annots.highlights = this.annots.highlights.filter(h => !ov.includes(h)); }
    this.annots.highlights.push(rec);
    this.saveAnnots();
    this.engine.clearSelection(); this.sel = null; this.hidePill();
    this.engine.renderHighlights();
    return rec;
  }

  addNote() {
    const sel = this.sel; if (!sel) return;
    const rect = sel.rect;
    let h = this.annots.highlights.find(x => this.engine.overlaps(sel, x));
    if (!h) h = this.applyColor('yellow'); else { this.engine.clearSelection(); this.sel = null; this.hidePill(); }
    setTimeout(() => this.showNote(h.id, this.engine.highlightRect(h.id) || rect), 40);
  }

  showNote(id, rect) {
    const h = this.annots.highlights.find(x => x.id === id); if (!h) return;
    if (this.noteFor) this.commitNote();
    this.noteFor = id;
    const card = $('#r-note', this.root);
    card.style.setProperty('--hl', HL_COLORS[h.color]);
    card.innerHTML = `<div class="nc-head">${icon('note', 18)}<b>Note</b><span class="grow"></span>
        <button class="icon-btn sm" data-del aria-label="Delete highlight">${icon('trash', 16)}</button><button class="btn primary" data-done style="padding:6px 14px">Done</button></div>
      <blockquote>“${esc(h.text.length > 120 ? h.text.slice(0, 120) + '…' : h.text)}”</blockquote>
      <textarea placeholder="Write a note…" rows="4">${esc(h.note || '')}</textarea>
      <div class="nc-colors">${Object.entries(HL_COLORS).map(([k, c]) => `<button class="dot ${h.color === k ? 'on' : ''}" data-c="${k}" style="background:${c}" aria-label="${k}"></button>`).join('')}</div>`;
    card.classList.remove('hidden');
    const rr = this.root.getBoundingClientRect(), cw = card.offsetWidth, ch = card.offsetHeight;
    const rx = (rect.left + rect.right) / 2 - rr.left;
    let y = rect.top - rr.top - ch - 14; if (y < 90) y = rect.bottom - rr.top + 14;
    card.style.left = clamp(rx - cw / 2, 12, rr.width - cw - 12) + 'px';
    card.style.top = clamp(y, 90, rr.height - ch - 120) + 'px';
    card.classList.remove('pop'); void card.offsetWidth; card.classList.add('pop');
    const ta = $('textarea', card); ta.focus();
    card.onclick = e => {
      if (e.target.closest('[data-done]')) this.commitNote();
      else if (e.target.closest('[data-del]')) { this.removeHighlight(id); this.noteFor = null; card.classList.add('hidden'); }
      else { const c = e.target.closest('[data-c]'); if (c) { h.color = c.dataset.c; card.style.setProperty('--hl', HL_COLORS[h.color]); $$('.dot', card).forEach(d => d.classList.toggle('on', d.dataset.c === h.color)); this.saveAnnots(); } }
    };
  }
  commitNote() {
    const id = this.noteFor; if (!id) return;
    const card = $('#r-note', this.root); const h = this.annots.highlights.find(x => x.id === id);
    if (h) { const v = $('textarea', card).value.trim(); h.note = v || null; this.saveAnnots(); }
    this.noteFor = null; card.classList.add('hidden');
    this.engine.renderHighlights();
  }
  removeHighlight(id) {
    const h = this.annots.highlights.find(x => x.id === id); if (!h) return;
    this.engine.removeHighlight && this.engine.removeHighlight(h);
    this.annots.highlights = this.annots.highlights.filter(x => x.id !== id);
    this.saveAnnots(); this.engine.renderHighlights();
  }

  // ------------------------------------------------------------ read along
  toggleListen() {
    const btn = $('[data-r="listen"]', this.root);
    if (this.player) { this.player.stop(); this.player = null; $('#r-player', this.root).classList.add('hidden'); btn.classList.remove('active'); return; }
    btn.classList.add('active');
    this.player = new ReadAlong(this, $('#r-player', this.root));
    this.player.start();
  }

  // ------------------------------------------------------------ companion drawer
  async toggleCompanion() {
    const el = $('#r-companion', this.root);
    const show = el.classList.contains('hidden');
    $('[data-r="split"]', this.root).classList.toggle('active', show);
    if (!show) { this.companion && this.companion.destroy && this.companion.destroy(); this.companion = null; el.classList.add('hidden'); this.root.classList.remove('split'); this.kickResize(); return; }
    el.classList.remove('hidden'); this.root.classList.add('split');
    el.style.width = (this.prefs.cw || 420) + 'px';
    el.innerHTML = `<div class="c-grip" id="c-grip"><i></i></div><div class="c-card glass-card lift"><div class="c-head"><button class="c-src" id="c-src"><span id="c-src-ic"></span><b id="c-src-t">Quick Notes</b>${icon('chevrons-up-down', 14)}</button><span class="grow"></span><button class="icon-btn sm" id="c-close" aria-label="Close">${icon('x', 16)}</button></div><div class="c-body" id="c-body"></div></div>`;
    $('#c-close', el).onclick = () => this.toggleCompanion();
    $('#c-src', el).onclick = e => this.pickCompanionSource(e.currentTarget);
    this.bindGrip(el);
    this.setCompanion('quick');
    this.kickResize();
  }
  kickResize() { setTimeout(() => window.dispatchEvent(new Event('resize')), 480); }
  bindGrip(el) {
    const grip = $('#c-grip', el); let sx, sw;
    grip.addEventListener('pointerdown', e => { sx = e.clientX; sw = el.offsetWidth; cap(grip, e.pointerId); });
    grip.addEventListener('pointermove', e => { if (sw == null) return; const w = clamp(sw - (e.clientX - sx), 320, Math.min(720, innerWidth * .6)); el.style.width = w + 'px'; this.prefs.cw = w; });
    grip.addEventListener('pointerup', () => { sw = null; this.savePrefs(); window.dispatchEvent(new Event('resize')); });
  }
  pickCompanionSource(anchor) {
    const nbs = S.items.filter(i => i.format === 'notebook');
    const pop = openPopover(anchor, `<div class="menu"><button class="menu-item" data-s="quick">${icon('note', 18)}<span>Quick Notes</span></button><div class="menu-sep"></div>${nbs.map(n => `<button class="menu-item" data-s="${n.id}">${icon('pen-square', 18)}<span>${esc(n.title)}</span></button>`).join('')}</div>`, { parent: this.root, align: 'start' });
    pop.addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (b) { closePopover(); this.setCompanion(b.dataset.s); } });
    anchor.dataset.popoverAnchor = '1';
  }
  async setCompanion(src) {
    const body = $('#c-body', this.root); if (!body) return;
    this.companion && this.companion.destroy && this.companion.destroy(); this.companion = null;
    if (src === 'quick') {
      $('#c-src-t', this.root).textContent = 'Quick Notes'; $('#c-src-ic', this.root).innerHTML = icon('note', 18);
      body.innerHTML = `<textarea class="quick" placeholder="Jot down thoughts while you read…" spellcheck="true">${esc(this.annots.quickNotes || 'Key takeaways\n• ')}</textarea>
        <div class="quick-foot"><button class="btn" id="q-ins">${icon('quote', 16)}Insert latest highlight</button></div>`;
      const ta = $('textarea', body);
      ta.addEventListener('input', () => { this.annots.quickNotes = ta.value; this.saveAnnots(); });
      $('#q-ins', body).onclick = () => { const h = this.annots.highlights[this.annots.highlights.length - 1]; if (!h) return toast('No highlights yet'); ta.value += `\n“${h.text}”\n• `; ta.dispatchEvent(new Event('input')); ta.scrollTop = ta.scrollHeight; };
    } else {
      const nb = itemById(src); if (!nb) return;
      $('#c-src-t', this.root).textContent = nb.title; $('#c-src-ic', this.root).innerHTML = icon('pen-square', 18);
      body.innerHTML = '';
      const { createEditor } = await import('./notebook.js');
      this.companion = await createEditor(body, nb, { compact: true });
    }
  }
}

// ======================================================================================
//  Read-along: Web Speech API with a timer-based progress estimate
// ======================================================================================
class ReadAlong {
  constructor(reader, el) { this.r = reader; this.el = el; this.i = 0; this.chunks = []; this.playing = false; this.speed = 1; this.progress = 0; this.tickT = null; this.gen = 0; }
  async start() {
    this.render();
    await this.load(); this.play();
  }
  async load() { this.chunks = await this.r.engine.readChunks(); this.i = 0; this.updateLabel(); }
  render() {
    this.el.classList.remove('hidden');
    this.el.innerHTML = `<span class="wave" id="p-wave">${icon('waveform', 22)}</span>
      <div class="pinfo"><b>Read Along</b><small id="p-label"></small><div class="bar"><i id="p-bar"></i></div></div>
      <button class="icon-btn" data-p="back" aria-label="Back">${icon('back15', 26)}</button>
      <button class="playbtn" data-p="toggle" aria-label="Play or pause"></button>
      <button class="icon-btn" data-p="fwd" aria-label="Forward">${icon('fwd15', 26)}</button>
      <button class="speed" data-p="speed">1x</button>
      <button class="icon-btn sm" data-p="close" aria-label="Close">${icon('x', 16)}</button>`;
    this.el.onclick = e => {
      const b = e.target.closest('[data-p]'); if (!b) return;
      ({ toggle: () => (this.playing ? this.pause() : this.play()), back: () => this.skip(-1), fwd: () => this.skip(1), close: () => this.r.toggleListen(),
        speed: () => { const s = [1, 1.25, 1.5]; this.speed = s[(s.indexOf(this.speed) + 1) % 3]; $('[data-p="speed"]', this.el).textContent = this.speed + 'x'; if (this.playing) this.speak(this.i); } }[b.dataset.p])();
    };
    this.paintBtn();
  }
  paintBtn() {
    $('[data-p="toggle"]', this.el).innerHTML = icon(this.playing ? 'pause' : 'play', 22);
    $('#p-wave', this.el).classList.toggle('on', this.playing);
  }
  updateLabel() {
    const l = $('#p-label', this.el); if (l) l.textContent = this.chunks.length ? `Passage ${Math.min(this.i + 1, this.chunks.length)} of ${this.chunks.length} · ${this.r.engine.pageLabel.replace(/ of .*/, '')}` : 'Nothing to read on this page';
    const b = $('#p-bar', this.el); if (b) b.style.width = this.chunks.length ? ((this.i + this.progress) / this.chunks.length * 100) + '%' : '0%';
  }
  play() {
    if (!this.chunks.length) return;
    this.playing = true; this.paintBtn(); this.speak(this.i);
  }
  pause() {
    this.playing = false; this.paintBtn(); this.gen++; clearInterval(this.tickT);
    window.speechSynthesis && speechSynthesis.cancel();
  }
  stop() { this.pause(); this.r.engine.setReading && this.r.engine.setReading(null); }
  speak(i) {
    this.gen++; const my = this.gen; clearInterval(this.tickT);
    window.speechSynthesis && speechSynthesis.cancel();
    if (i >= this.chunks.length) return this.advancePage();
    this.i = i; this.progress = 0;
    const chunk = this.chunks[i];
    this.guard(); this.r.engine.focusChunk(i);
    const total = chunk.text.length; const t0 = performance.now(); const cps = 15 * this.speed; let bnd = 0, bndAt = 0;
    const paint = () => {
      const est = clamp((performance.now() - t0) / 1000 * cps / total, 0, .999);
      this.progress = bnd ? clamp(Math.max(bnd / total, est * .6 + bnd / total * .4), 0, .999) : est;
      this.r.engine.setReading(i, this.progress); this.updateLabel();
    };
    const done = () => { if (my !== this.gen) return; clearInterval(this.tickT); this.r.engine.setReading(i, 1); this.speak(i + 1); };
    if (window.speechSynthesis && window.SpeechSynthesisUtterance) {
      const u = new SpeechSynthesisUtterance(chunk.text); u.rate = this.speed;
      u.onboundary = e => { bnd = e.charIndex; bndAt = performance.now(); void bndAt; };
      u.onend = done; u.onerror = ev => { if (ev.error === 'canceled' || ev.error === 'interrupted') return; done(); };
      this.tickT = setInterval(paint, 60);
      speechSynthesis.speak(u);
      // some browsers never fire onend for silent/no-voice systems: watchdog
      this.watch = setTimeout(() => { if (my === this.gen && !speechSynthesis.speaking) done(); }, 2500 + total * 120 / this.speed);
    } else {
      this.tickT = setInterval(() => { paint(); if (this.progress >= .995) done(); }, 60);
      setTimeout(() => { if (my === this.gen) done(); }, total / cps * 1000 + 100);
    }
  }
  async advancePage() {
    const before = this.r.engine.fraction;
    this.guard(); this.r.engine.next();
    await new Promise(r => setTimeout(r, 650));
    if (this.r.engine.fraction <= before) { this.pause(); this.updateLabel(); return; }
    await this.load(); if (this.playing) this.speak(0);
  }
  skip(d) {
    if (!this.chunks.length) return;
    const n = this.i + d;
    if (n < 0) { this.guard(); this.r.engine.prev(); setTimeout(async () => { await this.load(); this.i = Math.max(0, this.chunks.length - 1); this.playing ? this.speak(this.i) : this.updateLabel(); }, 650); return; }
    this.i = clamp(n, 0, this.chunks.length); this.playing ? this.speak(this.i) : (this.r.engine.setReading(this.i, 0), this.updateLabel());
  }
  onPageChange() {
    // The user turned the page themselves → restart reading from the top of the new page.
    if (this._self) return;
    clearTimeout(this._pc);
    this._pc = setTimeout(async () => {
      const sig = this.r.engine.pageLabel; if (sig === this._lastSig) return; this._lastSig = sig;
      const was = this.playing; this.gen++; clearInterval(this.tickT);
      window.speechSynthesis && speechSynthesis.cancel();
      await this.load(); if (was) this.speak(0);
    }, 150);
  }
  guard() { this._self = true; clearTimeout(this._sf); this._sf = setTimeout(() => { this._self = false; this._lastSig = this.r.engine.pageLabel; }, 1000); }
}

function cap(el, id) { try { el.setPointerCapture(id); } catch { /* synthetic or released pointer */ } }
