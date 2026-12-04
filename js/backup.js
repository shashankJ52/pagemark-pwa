// Backup & restore: everything on this device packed into one .zip (JSON + original files).
import { S, emit } from './store.js';
import { db } from './db.js';
import { loadEpub } from './importer.js';
import { download, toast } from './ui.js';

export async function exportBackup() {
  try {
    await loadEpub(); // brings in JSZip
    const zip = new window.JSZip();
    const dump = {};
    for (const s of ['items', 'folders', 'annots', 'nbpages', 'kv']) dump[s] = await db.all(s);
    zip.file('pagemark.json', JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), data: dump }));
    for (const b of await db.all('blobs')) zip.file(`files/${b.id}`, b.blob);
    const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
    download(blob, `PageMark-backup-${new Date().toISOString().slice(0, 10)}.zip`);
    toast('Backup saved');
  } catch (e) { console.error(e); toast('Backup failed'); }
}

export function importBackup() {
  const input = document.createElement('input');
  input.type = 'file'; input.accept = '.zip,application/zip';
  input.onchange = async () => {
    const file = input.files[0]; if (!file) return;
    if (!confirm('Restore this backup? It will replace everything currently stored in PageMark on this device.')) return;
    try {
      await loadEpub();
      const zip = await window.JSZip.loadAsync(file);
      const meta = JSON.parse(await zip.file('pagemark.json').async('string'));
      for (const s of db.STORES) await db.clear(s);
      for (const [store, rows] of Object.entries(meta.data)) for (const r of rows) await db.put(store, r);
      for (const name of Object.keys(zip.files)) {
        if (!name.startsWith('files/') || zip.files[name].dir) continue;
        const id = name.slice(6);
        const item = meta.data.items.find(i => i.id === id);
        const blob = await zip.file(name).async('blob');
        await db.put('blobs', { id, blob: new Blob([blob], { type: item?.format === 'epub' ? 'application/epub+zip' : 'application/pdf' }), type: '' });
      }
      location.reload();
    } catch (e) { console.error(e); toast('Could not read that backup'); }
  };
  input.click();
}
