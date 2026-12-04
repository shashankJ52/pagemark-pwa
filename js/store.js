import { db, requestPersistence } from './db.js';
import { SAMPLE_ITEMS, SAMPLE_FOLDERS, notebookSeed, sampleHighlights, sampleBookmarks } from './mock.js';
import { uid } from './ui.js';

export const S = {
  items: [], folders: [],
  filter: { type: 'all' },           // all | recent | favorites | notebooks | folder(id) | tag(name)
  search: '', layout: 'grid', sort: 'recent',
  expanded: new Set(['f-courses']),
  settings: { appearance: 'system' },
  opened: null,                       // item id currently open in reader / notebook
  persisted: false
};

const subs = new Set();
export const subscribe = fn => { subs.add(fn); return () => subs.delete(fn); };
export const emit = () => subs.forEach(fn => fn());

export async function init() {
  S.persisted = await requestPersistence();
  S.items = await db.all('items');
  S.folders = await db.all('folders');
  S.settings = Object.assign(S.settings, await db.kvGet('settings', {}));
  S.layout = await db.kvGet('layout', 'grid');
  S.sort = await db.kvGet('sort', 'recent');
  if (!(await db.kvGet('seeded', false))) await seed();
}

async function seed() {
  for (const f of SAMPLE_FOLDERS) { S.folders.push({ ...f }); await db.put('folders', { ...f }); }
  for (const it of SAMPLE_ITEMS) {
    const item = { ...it };
    S.items.push(item);
    await db.put('items', item);
    if (item.format === 'notebook') {
      const pages = notebookSeed(item.seedKind);
      for (let p = 0; p < item.pageCount; p++) {
        const pg = pages[p] || { texts: [], strokes: [] };
        await db.put('nbpages', { id: `${item.id}:${p}`, itemId: item.id, page: p, strokes: pg.strokes, texts: pg.texts });
      }
    } else if (item.progress > 0) {
      await db.put('annots', { id: item.id, highlights: sampleHighlights(item), bookmarks: sampleBookmarks(item), quickNotes: '' });
    }
  }
  await db.kvSet('seeded', true);
}

// ------------------------------------------------------------------ queries
export const folderById = id => S.folders.find(f => f.id === id);
export const itemById = id => S.items.find(i => i.id === id);
export const subfolders = parent => S.folders.filter(f => (f.parentId || null) === (parent || null)).sort((a, b) => a.name.localeCompare(b.name));
export const currentFolderId = () => (S.filter.type === 'folder' ? S.filter.id : null);

export function folderPath(id) {
  const out = []; let f = folderById(id);
  while (f) { out.unshift(f); f = folderById(f.parentId); }
  return out;
}

function matches(item, f) {
  switch (f.type) {
    case 'all': return true;
    case 'recent': return item.lastOpened > Date.now() - 14 * 86400000;
    case 'favorites': return item.fav;
    case 'notebooks': return item.format === 'notebook';
    case 'folder': return item.folderId === f.id;
    case 'tag': return item.tags.includes(f.name);
  }
  return true;
}
export const count = f => S.items.filter(i => matches(i, f)).length;
export const isSearching = () => S.search.trim().length > 0;

export function visibleItems() {
  let r;
  if (isSearching()) {
    const q = S.search.trim().toLowerCase();
    r = S.items.filter(i => i.title.toLowerCase().includes(q) || (i.author || '').toLowerCase().includes(q) || i.tags.some(t => t.toLowerCase().includes(q)));
  } else r = S.items.filter(i => matches(i, S.filter));
  const cmp = {
    recent: (a, b) => b.lastOpened - a.lastOpened,
    title: (a, b) => a.title.localeCompare(b.title),
    author: (a, b) => (a.author || '').localeCompare(b.author || ''),
    progress: (a, b) => b.progress - a.progress
  }[S.sort];
  return r.sort(cmp);
}

export const continueItem = () =>
  S.items.filter(i => i.format !== 'notebook' && i.progress > 0 && i.progress < 1).sort((a, b) => b.lastOpened - a.lastOpened)[0];
export const allTags = () => [...new Set(S.items.flatMap(i => i.tags))].sort();

export function filterTitle(f = S.filter) {
  switch (f.type) {
    case 'all': return 'All Documents';
    case 'recent': return 'Recent';
    case 'favorites': return 'Favorites';
    case 'notebooks': return 'Notebooks';
    case 'folder': return folderById(f.id)?.name || 'Folder';
    case 'tag': return '#' + f.name;
  }
}

// ------------------------------------------------------------------ mutations
export async function saveItem(item) { await db.put('items', item); }
export async function patchItem(id, patch, { silent = false } = {}) {
  const it = itemById(id); if (!it) return;
  Object.assign(it, patch);
  await db.put('items', it);
  if (!silent) emit();
}
export async function setSetting(k, v) { S.settings[k] = v; await db.kvSet('settings', S.settings); emit(); }
export async function setLayout(v) { S.layout = v; await db.kvSet('layout', v); emit(); }
export async function setSort(v) { S.sort = v; await db.kvSet('sort', v); emit(); }

export function select(filter) { S.filter = filter; S.search = ''; emit(); }

export async function toggleFav(id) { const it = itemById(id); if (it) await patchItem(id, { fav: !it.fav }); }
export async function moveItem(id, folderId) { await patchItem(id, { folderId: folderId || null }); }

export async function deleteItem(id) {
  S.items = S.items.filter(i => i.id !== id);
  await db.del('items', id); await db.del('blobs', id); await db.del('annots', id); await db.delNotebookPages(id);
  emit();
}

export async function addFolder(name, color, parentId) {
  const f = { id: uid(), name: name.trim() || 'Untitled Folder', color, parentId: parentId || null };
  S.folders.push(f); await db.put('folders', f);
  if (parentId) S.expanded.add(parentId);
  S.filter = { type: 'folder', id: f.id };
  emit();
  return f;
}

export async function deleteFolder(id) {
  const f = folderById(id); if (!f) return;
  for (const it of S.items.filter(i => i.folderId === id)) await patchItem(it.id, { folderId: f.parentId }, { silent: true });
  for (const sub of S.folders.filter(x => x.parentId === id)) { sub.parentId = f.parentId; await db.put('folders', sub); }
  S.folders = S.folders.filter(x => x.id !== id); await db.del('folders', id);
  if (S.filter.type === 'folder' && S.filter.id === id) S.filter = { type: 'all' };
  emit();
}

export async function addNotebook({ title, cover, paper, folderId }) {
  const item = {
    id: uid(), title: title.trim() || 'Untitled Notebook', author: '', format: 'notebook', source: 'user', cover, folderId: folderId || null,
    tags: [], progress: 0, fav: false, lastOpened: Date.now(), pageCount: 1, chapters: [], genre: 'design', paper, lastPage: 0, addedAt: Date.now()
  };
  S.items.unshift(item);
  await db.put('items', item);
  await db.put('nbpages', { id: `${item.id}:0`, itemId: item.id, page: 0, strokes: [], texts: [] });
  emit();
  return item;
}

export async function recordProgress(id, page, pageCount, extra = {}) {
  const it = itemById(id); if (!it) return;
  it.lastPage = page;
  it.progress = pageCount > 1 ? Math.min(1, (page + 1) / pageCount) : it.progress;
  Object.assign(it, extra);
  await db.put('items', it);
}

export async function loadAnnots(item) {
  const a = await db.get('annots', item.id);
  return a || { id: item.id, highlights: [], bookmarks: [], quickNotes: '' };
}
export const saveAnnots = a => db.put('annots', a);

export async function ready() { return true; }
