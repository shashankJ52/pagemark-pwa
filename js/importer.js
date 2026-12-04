// Real file import: copies PDFs/EPUBs into IndexedDB and extracts title, author, outline and a cover.
import { S, emit, currentFolderId } from './store.js';
import { db } from './db.js';
import { uid, esc, toast, fmtBytes } from './ui.js';
import { COVERS } from './mock.js';
import { icon } from './icons.js';

const COVER_KEYS = Object.keys(COVERS);

let pdfjsPromise;
export function loadPdfjs() {
  if (!pdfjsPromise) pdfjsPromise = import('../vendor/pdf.min.mjs').then(m => { m.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href; return m; });
  return pdfjsPromise;
}
let epubPromise;
export function loadEpub() {
  if (!epubPromise) epubPromise = (async () => {
    for (const src of ['vendor/jszip.min.js', 'vendor/epub.min.js']) {
      await new Promise((res, rej) => { const s = document.createElement('script'); s.src = new URL('../' + src, import.meta.url).href; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    }
    return window.ePub;
  })();
  return epubPromise;
}

const kindOf = f => (/\.epub$/i.test(f.name) || f.type === 'application/epub+zip') ? 'epub' : (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') ? 'pdf' : null;
const cleanName = n => n.replace(/\.(pdf|epub)$/i, '').replace(/[_]+/g, ' ').trim();

function canvasToCover(canvas, w = 360) {
  const c = document.createElement('canvas');
  const r = 0.72;
  c.width = w; c.height = Math.round(w / r);
  const ctx = c.getContext('2d');
  const s = Math.max(c.width / canvas.width, c.height / canvas.height);
  ctx.drawImage(canvas, (c.width - canvas.width * s) / 2, 0, canvas.width * s, canvas.height * s);
  return c.toDataURL('image/jpeg', .78);
}

async function pdfMeta(file) {
  const pdfjs = await loadPdfjs();
  const buf = await file.arrayBuffer();
  const doc = await pdfjs.getDocument({ data: buf.slice(0) }).promise;
  const meta = { pageCount: doc.numPages, title: null, author: '', chapters: [], coverImg: null };
  try { const info = (await doc.getMetadata()).info; if (info?.Title) meta.title = info.Title; if (info?.Author) meta.author = info.Author; } catch { /* optional */ }
  try {
    const outline = await doc.getOutline();
    for (const o of (outline || []).slice(0, 60)) {
      let dest = o.dest; if (typeof dest === 'string') dest = await doc.getDestination(dest);
      if (dest && dest[0]) meta.chapters.push({ title: o.title, start: await doc.getPageIndex(dest[0]) });
    }
  } catch { /* optional */ }
  try {
    const page = await doc.getPage(1);
    const vp = page.getViewport({ scale: 1 });
    const scale = 420 / vp.width;
    const c = document.createElement('canvas');
    const v = page.getViewport({ scale });
    c.width = v.width; c.height = v.height;
    await page.render({ canvasContext: c.getContext('2d'), viewport: v }).promise;
    meta.coverImg = canvasToCover(c);
  } catch { /* optional */ }
  doc.destroy();
  return meta;
}

async function epubMeta(file) {
  const ePub = await loadEpub();
  const book = ePub(await file.arrayBuffer());
  await book.ready;
  const md = await book.loaded.metadata;
  const nav = await book.loaded.navigation;
  const meta = { pageCount: Math.max(book.spine.length, 1), title: md.title || null, author: md.creator || '', chapters: [], coverImg: null };
  meta.chapters = (nav.toc || []).slice(0, 80).map((t, i) => ({ title: (t.label || '').trim() || `Section ${i + 1}`, start: 0, href: t.href }));
  try {
    const url = await book.coverUrl();
    if (url) {
      const img = new Image(); img.src = url; await img.decode();
      const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext('2d').drawImage(img, 0, 0);
      meta.coverImg = canvasToCover(c);
    }
  } catch { /* optional */ }
  book.destroy();
  return meta;
}

export async function importFiles(files, listEl) {
  const valid = files.filter(f => kindOf(f));
  if (!valid.length) { toast('Only PDF and EPUB files can be imported'); return; }
  let done = 0;
  for (const file of valid) {
    const row = document.createElement('div');
    row.className = 'imp';
    row.innerHTML = `${icon(kindOf(file) === 'epub' ? 'book' : 'file', 20)}<span class="n">${esc(file.name)}</span><span class="st">${fmtBytes(file.size)}</span><div class="bar"><i style="width:15%"></i></div>`;
    listEl && listEl.appendChild(row);
    const setP = p => { const i = row.querySelector('.bar i'); if (i) i.style.width = p + '%'; };
    const fmt = kindOf(file);
    try {
      let meta;
      try { meta = fmt === 'pdf' ? await pdfMeta(file) : await epubMeta(file); setP(70); }
      catch (err) { console.warn('metadata extraction failed', err); meta = { pageCount: 1, title: null, author: '', chapters: [], coverImg: null }; }
      const id = uid();
      await db.put('blobs', { id, blob: file, type: file.type || (fmt === 'pdf' ? 'application/pdf' : 'application/epub+zip') });
      const item = {
        id, title: (meta.title && meta.title.trim()) || cleanName(file.name), author: meta.author || '', format: fmt, source: 'file',
        cover: COVER_KEYS[Math.floor(Math.random() * COVER_KEYS.length)], coverImg: meta.coverImg, folderId: currentFolderId(), tags: ['imported'],
        progress: 0, fav: false, lastOpened: Date.now(), pageCount: meta.pageCount, chapters: meta.chapters, genre: 'design', paper: 'lined',
        lastPage: 0, addedAt: Date.now(), fileName: file.name
      };
      await db.put('items', item);
      S.items.unshift(item);
      setP(100); row.querySelector('.st').textContent = 'Imported'; done++;
      emit();
    } catch (err) {
      console.error(err);
      row.querySelector('.st').textContent = 'Failed';
    }
  }
  if (done) toast(done === 1 ? 'Imported 1 file' : `Imported ${done} files`);
}
