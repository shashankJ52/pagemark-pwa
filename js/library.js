import { S, subscribe, emit, select, count, subfolders, folderById, folderPath, visibleItems, continueItem, allTags, filterTitle,
  currentFolderId, isSearching, itemById, toggleFav, moveItem, deleteItem, deleteFolder, setLayout, setSort, setSetting } from './store.js';
import { COVERS, FOLDER_COLORS } from './mock.js';
import { icon } from './icons.js';
import { $, $$, esc, openMenu, toast, fmtBytes } from './ui.js';
import { storageEstimate } from './db.js';
import { openDocument } from './main.js';
import { openNewNotebook, openNewFolder, openImport } from './sheets.js';
import { exportBackup, importBackup } from './backup.js';

const PAPER_ICON = { blank: 'doc', lined: 'list', dots: 'grid', grid: 'grid' };
const TAG_COLORS = Object.values(FOLDER_COLORS);
const tagColor = t => TAG_COLORS[[...t].reduce((a, c) => a + c.charCodeAt(0), 0) % TAG_COLORS.length];

// ------------------------------------------------------------ covers
export function coverHTML(item, { badges = true } = {}) {
  const [c1, c2] = COVERS[item.cover] || COVERS.ocean;
  const vars = `--c1:${c1};--c2:${c2}`;
  if (item.format === 'notebook') {
    return `<div class="cover nb" data-cover="${item.id}" style="${vars}">
      <div class="rings">${'<i></i>'.repeat(9)}</div>
      <div class="plate">${icon(PAPER_ICON[item.paper] || 'doc', 28)}<div class="plate-title">${esc(item.title)}</div><div class="plate-sub">${esc(item.paper)}</div></div>
      ${badges && item.fav ? `<div class="fav">${icon('star', 24)}</div>` : ''}
    </div>`;
  }
  const inner = item.coverImg
    ? `<img class="cimg" src="${item.coverImg}" alt="">`
    : `<div class="motif"></div><div class="ctext"><div class="ctitle">${esc(item.title)}</div><div class="cauth">${esc(item.author)}</div></div>`;
  let badge = '';
  if (badges) {
    const p = item.progress || 0;
    badge = p <= 0 ? `<div class="badge"><div class="new">NEW</div></div>` :
      `<div class="badge"><div class="ring"><svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15.5" fill="none" stroke="rgba(255,255,255,.25)" stroke-width="3"/><circle cx="18" cy="18" r="15.5" fill="none" stroke="${p >= 1 ? '#4ADE80' : '#fff'}" stroke-width="3" stroke-linecap="round" stroke-dasharray="${(97.4 * Math.min(p, 1)).toFixed(1)} 97.4"/></svg><b>${p >= 1 ? '✓' : Math.round(p * 100)}</b></div></div>`;
  }
  return `<div class="cover bk" data-cover="${item.id}" style="${vars}">${inner}
    ${badges ? `<div class="kind">${item.format.toUpperCase()}</div>` : ''}${badges && item.fav ? `<div class="fav">${icon('star', 24)}</div>` : ''}${badge}</div>`;
}

// ------------------------------------------------------------ mount
let root;
export function mountLibrary(el) {
  root = el;
  root.innerHTML = `
    <div class="ambient"><i></i><i></i><i></i></div>
    <div class="shell" id="shell">
      <aside class="sidebar glass-card lift" id="sidebar"></aside>
      <main class="main">
        <div class="topbar">
          <button class="icon-btn glass-pill" data-act="side-toggle" aria-label="Toggle sidebar" style="width:42px;height:42px">${icon('sidebar', 20)}</button>
          <div class="grow"></div>
          <label class="searchbox glass-pill">${icon('search', 18)}<input id="search" type="search" placeholder="Search titles, authors, tags" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
          <div class="pillbar glass-pill" id="layout-toggle"></div>
          <button class="icon-btn glass-pill" data-act="sort" aria-label="Sort" style="width:42px;height:42px">${icon('sort', 18)}</button>
        </div>
        <div class="main-scroll" id="main-scroll"></div>
        <div class="action-bar glass-pill lift">
          <button class="btn" data-act="new-notebook">${icon('pen-square', 18)}New Notebook</button>
          <button class="btn" data-act="new-folder">${icon('folder-plus', 18)}New Folder</button>
          <button class="btn primary" data-act="import">${icon('download', 18)}Import PDF/EPUB</button>
        </div>
      </main>
    </div>
    <div class="dropzone" id="dropzone"><div class="box glass-card lift">${icon('download', 54)}<h3>Drop to import</h3><div style="color:var(--text-2)">PDF and EPUB files</div></div></div>`;

  $('#search').addEventListener('input', e => { S.search = e.target.value; renderMain(); renderSidebar(); });
  root.addEventListener('click', onClick);
  root.addEventListener('contextmenu', onContext);
  setupLongPress();
  setupDrop();
  subscribe(() => { renderSidebar(); renderMain(); renderToolbar(); });
  renderSidebar(); renderMain(); renderToolbar();
  if (matchMedia('(max-width: 960px)').matches) $('#shell').classList.remove('side-open');
}

// ------------------------------------------------------------ sidebar
function sRow({ ic, color, title, n, sel, act, data = '', depth = 0, chev = null, ctx = '' }) {
  return `<button class="srow ${sel ? 'sel' : ''}" data-act="${act}" ${data} ${ctx} style="padding-left:${10 + depth * 16}px">
    ${chev === null ? '' : `<span class="chev ${chev ? 'open' : ''}" data-act="toggle-folder" ${data}>${chev === 'none' ? '' : icon('chevron-right', 13)}</span>`}
    <span class="sbadge" style="background:${color}">${icon(ic, 16)}</span>
    <span class="stitle">${esc(title)}</span>${n != null ? `<span class="scount">${n}</span>` : ''}</button>`;
}

function folderBranch(parent, depth) {
  return subfolders(parent).map(f => {
    const kids = subfolders(f.id).length > 0;
    const open = S.expanded.has(f.id);
    const sel = S.filter.type === 'folder' && S.filter.id === f.id;
    return sRow({ ic: 'folder', color: FOLDER_COLORS[f.color], title: f.name, n: count({ type: 'folder', id: f.id }), sel, act: 'filter',
      data: `data-type="folder" data-id="${f.id}"`, depth, chev: kids ? open : 'none', ctx: `data-folder="${f.id}"` }) + (kids && open ? folderBranch(f.id, depth + 1) : '');
  }).join('');
}

export async function renderSidebar() {
  const f = S.filter;
  const q = (t, ic, color, title) => sRow({ ic, color, title, n: count({ type: t }), sel: f.type === t && !isSearching(), act: 'filter', data: `data-type="${t}"` });
  const appearance = ['system', 'light', 'dark'].map(m =>
    `<button class="${S.settings.appearance === m ? 'on' : ''}" data-act="appearance" data-m="${m}" aria-label="${m}">${icon(m === 'system' ? 'monitor' : m === 'light' ? 'sun' : 'moon', 16)}</button>`).join('');
  $('#sidebar').innerHTML = `
    <div class="side-head"><div class="brand"><span class="logo">${icon('bookmark', 17)}</span>PageMark</div>
      <button class="icon-btn sm" data-act="side-toggle" aria-label="Hide sidebar">${icon('x', 16)}</button></div>
    <div class="side-scroll">
      ${q('all', 'library', '#5B6CF9', 'All Documents')}${q('recent', 'clock', '#FF9A3D', 'Recent')}${q('favorites', 'star', '#F5B500', 'Favorites')}${q('notebooks', 'pen-square', '#39C07F', 'Notebooks')}
      <div class="side-section"><span class="eyebrow">Folders</span><button class="icon-btn sm" data-act="new-folder" aria-label="New folder">${icon('plus', 16)}</button></div>
      ${folderBranch(null, 0)}
      <div class="side-section"><span class="eyebrow">Tags</span></div>
      ${allTags().map(t => sRow({ ic: 'hash', color: tagColor(t), title: t, n: count({ type: 'tag', name: t }), sel: f.type === 'tag' && f.name === t && !isSearching(), act: 'filter', data: `data-type="tag" data-name="${esc(t)}"` })).join('')}
    </div>
    <div class="side-foot glass-card thin">
      <div class="segmented" style="display:flex">${appearance.replace(/<button/g, '<button style="flex:1;justify-content:center"')}</div>
      <div class="meta">${icon('hard-drive', 14)}<span id="storage-meta">Stored on this device · ${S.items.length} items</span></div>
      <div class="row"><button class="btn" data-act="backup">${icon('upload', 15)}Backup</button><button class="btn" data-act="restore">${icon('download', 15)}Restore</button></div>
    </div>`;
  $$('#sidebar .segmented button').forEach(b => b.classList.toggle('on', b.dataset.m === S.settings.appearance));
  const est = await storageEstimate();
  const el = $('#storage-meta');
  if (el && est && est.usage != null) el.textContent = `On this device · ${S.items.length} items · ${fmtBytes(est.usage)}${S.persisted ? ' · persistent' : ''}`;
}

function renderToolbar() {
  $('#layout-toggle').innerHTML = ['grid', 'list'].map(l =>
    `<button class="icon-btn sm ${S.layout === l ? 'active' : ''}" data-act="layout" data-l="${l}" aria-label="${l} layout">${icon(l === 'grid' ? 'grid' : 'list', 17)}</button>`).join('');
}

// ------------------------------------------------------------ main
function cell(item) {
  return `<div class="cell" data-act="open" data-id="${item.id}" role="button" tabindex="0">
    <button class="icon-btn more" data-act="more" data-id="${item.id}" aria-label="More">${icon('more', 18)}</button>
    ${coverHTML(item)}
    <div class="ct">${esc(item.title)}</div><div class="cs">${esc(item.format === 'notebook' ? item.pageCount + ' pages' : item.author)}</div></div>`;
}

function row(item) {
  return `<div class="row glass-card" data-act="open" data-id="${item.id}" role="button" tabindex="0">
    ${coverHTML(item, { badges: false })}
    <div class="rt"><b>${esc(item.title)}</b><span class="a">${esc(item.format === 'notebook' ? item.pageCount + ' pages' : item.author)}</span>
      <div class="tags">${item.tags.slice(0, 3).map(t => `<span class="chip" style="color:${tagColor(t)};background:${tagColor(t)}2e">#${esc(t)}</span>`).join('')}</div></div>
    <div class="kindc">${icon(item.format === 'notebook' ? 'pen-square' : item.format === 'epub' ? 'book' : 'file', 15)}${item.format === 'notebook' ? 'Notebook' : item.format.toUpperCase()}</div>
    <div class="rp">${item.format === 'notebook' ? '' : `<div class="bar"><i style="width:${Math.round(item.progress * 100)}%"></i></div>${item.progress >= 1 ? 'Finished' : Math.round(item.progress * 100) + '%'}`}</div>
    <button class="icon-btn sm rstar ${item.fav ? 'on' : ''}" data-act="fav" data-id="${item.id}" aria-label="Favorite">${icon('star', 18)}</button>
    <button class="icon-btn sm" data-act="more" data-id="${item.id}" aria-label="More">${icon('more', 18)}</button></div>`;
}

export function renderMain() {
  const sc = $('#main-scroll');
  const top = sc.scrollTop;
  const items = visibleItems();
  const searching = isSearching();
  const f = S.filter;
  const crumbs = f.type === 'folder' && !searching
    ? `<div class="crumbs"><button data-act="filter" data-type="all">Library</button>${folderPath(f.id).map(p => `${icon('chevron-right', 12)}<button data-act="filter" data-type="folder" data-id="${p.id}">${esc(p.name)}</button>`).join('')}</div>` : '';
  const resume = !searching && f.type === 'all' ? continueItem() : null;
  const subs = !searching && f.type === 'folder' ? subfolders(f.id) : [];

  sc.innerHTML = `
    <div class="lib-head">${crumbs}<h1 class="lib-title">${searching ? `Results for “${esc(S.search.trim())}”` : esc(filterTitle())}</h1>
      <div class="lib-sub">${items.length} ${items.length === 1 ? 'item' : 'items'}</div></div>
    ${resume ? `<div class="continue glass-card lift">${coverHTML(resume, { badges: false }).replace('class="cover', 'style="transform:none" class="cover').replace('data-cover', 'data-x')}
      <div class="info"><div class="eyebrow">Continue reading</div><h2>${esc(resume.title)}</h2>
      <div class="sub">${esc(resume.author)}${resume.chapters.length ? ' · ' + esc(chapterFor(resume)) : ''}</div>
      <div class="prog"><div class="bar"><i style="width:${Math.round(resume.progress * 100)}%"></i></div><span>${Math.round(resume.progress * 100)}% read</span></div></div>
      <button class="btn primary" data-act="open" data-id="${resume.id}">${icon('play', 16)}Resume</button></div>` : ''}
    ${subs.length ? `<div class="folder-tiles">${subs.map(s => `<button class="ftile glass-card" data-act="filter" data-type="folder" data-id="${s.id}" data-folder="${s.id}">
      <span style="color:${FOLDER_COLORS[s.color]}">${icon('folder', 30)}</span><span><div class="t">${esc(s.name)}</div><div class="s">${count({ type: 'folder', id: s.id })} items</div></span></button>`).join('')}</div>` : ''}
    ${items.length === 0 ? `<div class="empty">${icon(searching ? 'search' : 'folder', 46)}<h3>${searching ? 'No matches' : 'Nothing here yet'}</h3><div>${searching ? 'Try a different title, author or tag.' : 'Create a notebook or import a PDF or EPUB to get started.'}</div></div>`
      : S.layout === 'grid' ? `<div class="grid">${items.map(cell).join('')}</div>` : `<div class="list">${items.map(row).join('')}</div>`}`;
  sc.scrollTop = top;
}

function chapterFor(item) {
  let c = item.chapters[0];
  for (const ch of item.chapters) if (ch.start <= item.lastPage) c = ch;
  return c ? c.title : '';
}

// ------------------------------------------------------------ interactions
function onClick(e) {
  const t = e.target.closest('[data-act]');
  if (!t) return;
  const act = t.dataset.act;
  const id = t.dataset.id;
  switch (act) {
    case 'filter': {
      const ty = t.dataset.type;
      select(ty === 'folder' ? { type: 'folder', id } : ty === 'tag' ? { type: 'tag', name: t.dataset.name } : { type: ty });
      $('#search').value = '';
      $('#shell').classList.remove('side-open');
      break;
    }
    case 'toggle-folder': {
      e.stopPropagation();
      S.expanded.has(id) ? S.expanded.delete(id) : S.expanded.add(id);
      emit();
      break;
    }
    case 'open': { const it = itemById(id); if (it) openDocument(it, t.querySelector('.cover')); break; }
    case 'fav': e.stopPropagation(); toggleFav(id); break;
    case 'more': e.stopPropagation(); itemMenu(itemById(id), t); break;
    case 'new-notebook': openNewNotebook(); break;
    case 'new-folder': openNewFolder(currentFolderId()); break;
    case 'import': openImport(); break;
    case 'layout': setLayout(t.dataset.l); break;
    case 'sort': openMenu(t, [['recent', 'Recently Opened'], ['title', 'Title'], ['author', 'Author'], ['progress', 'Progress']].map(([k, l]) => ({ label: l, active: S.sort === k, action: () => setSort(k) }))); break;
    case 'side-toggle': {
      const sh = $('#shell');
      if (matchMedia('(max-width: 960px)').matches) sh.classList.toggle('side-open'); else sh.classList.toggle('side-collapsed');
      break;
    }
    case 'appearance': setSetting('appearance', t.dataset.m); break;
    case 'backup': exportBackup(); break;
    case 'restore': importBackup(); break;
  }
}

function itemMenu(item, anchor) {
  if (!item) return;
  const folders = S.folders.slice().sort((a, b) => a.name.localeCompare(b.name));
  openMenu(anchor, [
    { label: 'Open', icon: 'book', action: () => openDocument(item, $(`[data-cover="${item.id}"]`)) },
    { label: item.fav ? 'Remove from Favorites' : 'Add to Favorites', icon: 'star', action: () => toggleFav(item.id) },
    { label: 'Move to Folder…', icon: 'folder', action: () => moveMenu(item, anchor) },
    { divider: true },
    { label: 'Delete', icon: 'trash', danger: true, action: async () => { if (confirm(`Delete “${item.title}”? This removes it from this device.`)) { await deleteItem(item.id); toast(`Deleted “${item.title}”`); } } }
  ], { align: anchor.getBoundingClientRect ? 'start' : 'start' });
}
function moveMenu(item, anchor) {
  const rows = [{ label: 'Library (no folder)', icon: 'library', active: !item.folderId, action: () => { moveItem(item.id, null); toast('Moved to Library'); } },
    ...S.folders.slice().sort((a, b) => a.name.localeCompare(b.name)).map(f => ({ label: f.name, icon: 'folder', active: item.folderId === f.id, action: () => { moveItem(item.id, f.id); toast(`Moved to ${f.name}`); } }))];
  setTimeout(() => openMenu(anchor, rows, { align: 'start' }), 30);
}

function onContext(e) {
  const fol = e.target.closest('[data-folder]');
  if (fol) {
    e.preventDefault();
    const f = folderById(fol.dataset.folder);
    openMenu({ x: e.clientX, y: e.clientY }, [
      { label: 'New Subfolder', icon: 'folder-plus', action: () => openNewFolder(f.id) },
      { label: 'Delete Folder', icon: 'trash', danger: true, action: async () => { await deleteFolder(f.id); toast(`Deleted folder “${f.name}”`); } }
    ], { align: 'start' });
    return;
  }
  const c = e.target.closest('[data-act="open"][data-id]');
  if (c) { e.preventDefault(); itemMenu(itemById(c.dataset.id), { x: e.clientX, y: e.clientY, getBoundingClientRect() { return { left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY, width: 0, height: 0 }; } }); }
}

// iPad Safari has no contextmenu on long-press, so emulate it.
function setupLongPress() {
  let timer, sx, sy, target;
  root.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse') return;
    target = e.target.closest('[data-act="open"][data-id]');
    if (!target) return;
    sx = e.clientX; sy = e.clientY;
    timer = setTimeout(() => {
      const it = itemById(target.dataset.id);
      const pt = { left: sx, right: sx, top: sy, bottom: sy, width: 0, height: 0 };
      itemMenu(it, { getBoundingClientRect: () => pt });
      target.dataset.suppress = '1';
    }, 520);
  });
  const cancel = () => clearTimeout(timer);
  root.addEventListener('pointermove', e => { if (Math.hypot(e.clientX - sx, e.clientY - sy) > 10) cancel(); });
  root.addEventListener('pointerup', cancel);
  root.addEventListener('pointercancel', cancel);
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-suppress]');
    if (t) { delete t.dataset.suppress; e.stopPropagation(); e.preventDefault(); }
  }, true);
}

function setupDrop() {
  const dz = $('#dropzone');
  let depth = 0;
  const hasFiles = e => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  window.addEventListener('dragenter', e => { if (hasFiles(e)) { depth++; dz.classList.add('show'); } });
  window.addEventListener('dragleave', e => { if (hasFiles(e) && --depth <= 0) { depth = 0; dz.classList.remove('show'); } });
  window.addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); });
  window.addEventListener('drop', async e => {
    if (!hasFiles(e)) return;
    e.preventDefault(); depth = 0; dz.classList.remove('show');
    const { importFiles } = await import('./importer.js');
    importFiles([...e.dataTransfer.files]);
  });
}
