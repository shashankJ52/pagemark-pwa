import { S, addFolder, addNotebook } from './store.js';
import { COVERS, FOLDER_COLORS } from './mock.js';
import { icon } from './icons.js';
import { $, $$, esc, openModal, toast } from './ui.js';
import { coverHTML } from './library.js';
import { openDocument } from './main.js';

const PAPERS = ['blank', 'lined', 'dots', 'grid'];
export const paperCSS = {
  blank: '',
  lined: 'background-image:repeating-linear-gradient(to bottom,transparent 0,transparent 31px,rgba(143,168,207,.45) 31px,rgba(143,168,207,.45) 32px);background-position:0 10px',
  dots: 'background-image:radial-gradient(circle,rgba(124,141,175,.7) 1.3px,transparent 1.6px);background-size:14px 14px',
  grid: 'background-image:linear-gradient(rgba(143,168,207,.5) 1px,transparent 1px),linear-gradient(90deg,rgba(143,168,207,.5) 1px,transparent 1px);background-size:14px 14px'
};

const head = (title, confirm, disabled = false) => `<div class="sheet-head"><button class="btn" data-close>Cancel</button><h3>${title}</h3>
  ${confirm ? `<button class="btn primary" id="confirm" ${disabled ? 'disabled' : ''}>${confirm}</button>` : '<span style="width:80px"></span>'}</div>`;

const folderOptions = (sel, rootLabel) => `<option value="">${rootLabel}</option>` +
  S.folders.slice().sort((a, b) => a.name.localeCompare(b.name)).map(f => `<option value="${f.id}" ${f.id === sel ? 'selected' : ''}>${esc(f.name)}</option>`).join('');

export function openNewNotebook() {
  let cover = 'ocean', paper = 'lined', title = '';
  const m = openModal(`${head('New Notebook', 'Create')}
    <div class="sheet-body"><div class="nb-preview"><div id="prev"></div><div class="fields">
      <div class="field"><label>Title</label><input class="input" id="nb-title" placeholder="Untitled Notebook" autocomplete="off"></div>
      <div class="field"><label>Cover</label><div class="swatches" id="covers">${Object.entries(COVERS).map(([k, [a, b]]) =>
        `<button class="sw" data-c="${k}" style="background:linear-gradient(135deg,${a},${b});color:${a}" aria-label="${k}"></button>`).join('')}</div></div>
      <div class="field"><label>Paper</label><div class="papers" id="papers">${PAPERS.map(p =>
        `<button class="paper-opt" data-p="${p}"><div class="pp" style="background-color:#FFFDF8;${paperCSS[p]}"></div>${p === 'dots' ? 'Dot Grid' : p[0].toUpperCase() + p.slice(1)}</button>`).join('')}</div></div>
      <div class="field"><label>Folder</label><select class="input" id="nb-folder">${folderOptions(S.filter.type === 'folder' ? S.filter.id : '', 'None')}</select></div>
    </div></div></div>`);
  const draw = () => {
    $('#prev', m.el).innerHTML = coverHTML({ id: 'preview', title: title || 'Untitled Notebook', format: 'notebook', cover, paper, fav: false }, { badges: false });
    $$('#covers .sw', m.el).forEach(b => b.classList.toggle('on', b.dataset.c === cover));
    $$('#papers .paper-opt', m.el).forEach(b => b.classList.toggle('on', b.dataset.p === paper));
  };
  draw();
  m.el.addEventListener('click', e => {
    const c = e.target.closest('[data-c]'); if (c) { cover = c.dataset.c; draw(); }
    const p = e.target.closest('[data-p]'); if (p) { paper = p.dataset.p; draw(); }
  });
  $('#nb-title', m.el).addEventListener('input', e => { title = e.target.value; draw(); });
  $('#nb-title', m.el).focus();
  $('#confirm', m.el).addEventListener('click', async () => {
    const item = await addNotebook({ title, cover, paper, folderId: $('#nb-folder', m.el).value || null });
    m.close();
    setTimeout(() => openDocument(item, document.querySelector(`[data-cover="${item.id}"]`)), 380);
  });
}

export function openNewFolder(parent = null) {
  let color = 'blue', name = '';
  const m = openModal(`${head('New Folder', 'Create')}
    <div class="sheet-body" style="align-items:stretch">
      <div style="text-align:center" id="fprev"></div>
      <input class="input" id="f-name" placeholder="Folder name" style="text-align:center" autocomplete="off">
      <div class="swatches" id="fcolors" style="justify-content:center">${Object.entries(FOLDER_COLORS).map(([k, c]) => `<button class="sw" data-c="${k}" style="background:${c};color:${c}" aria-label="${k}"></button>`).join('')}</div>
      <div class="field"><label>Location</label><select class="input" id="f-parent">${folderOptions(parent, 'Library')}</select></div></div>`);
  const draw = () => {
    $('#fprev', m.el).innerHTML = `<span style="color:${FOLDER_COLORS[color]};filter:drop-shadow(0 8px 12px ${FOLDER_COLORS[color]}66)">${icon('folder', 72)}</span>`;
    $$('#fcolors .sw', m.el).forEach(b => b.classList.toggle('on', b.dataset.c === color));
  };
  draw();
  m.el.addEventListener('click', e => { const c = e.target.closest('[data-c]'); if (c) { color = c.dataset.c; draw(); } });
  $('#f-name', m.el).addEventListener('input', e => (name = e.target.value));
  $('#f-name', m.el).focus();
  $('#confirm', m.el).addEventListener('click', async () => {
    const f = await addFolder(name, color, $('#f-parent', m.el).value || null);
    m.close(); toast(`Created folder “${f.name}”`);
  });
}

export function openImport() {
  const m = openModal(`${head('Import Documents', null)}
    <div class="sheet-body">
      <label class="drop-target" id="dt" style="cursor:pointer">${icon('download', 34)}<b>Drag PDF or EPUB files here</b>or tap to choose from the Files app
        <input type="file" id="file-input" accept=".pdf,.epub,application/pdf,application/epub+zip" multiple hidden></label>
      <div class="import-list" id="imp-list"></div>
      <div style="font-size:12.5px;color:var(--text-2);display:flex;gap:8px">${icon('info', 16)}<span>Files are copied into PageMark's private storage on this device. Nothing is uploaded.</span></div>
    </div>`);
  const input = $('#file-input', m.el), dt = $('#dt', m.el);
  const go = async files => {
    const { importFiles } = await import('./importer.js');
    await importFiles(files, $('#imp-list', m.el));
    setTimeout(m.close, 500);
  };
  input.addEventListener('change', () => go([...input.files]));
  ['dragenter', 'dragover'].forEach(ev => dt.addEventListener(ev, e => { e.preventDefault(); dt.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => dt.addEventListener(ev, () => dt.classList.remove('over')));
  dt.addEventListener('drop', e => { e.preventDefault(); e.stopPropagation(); go([...e.dataTransfer.files]); });
}
