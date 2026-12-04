import { S, init, subscribe, patchItem, itemById } from './store.js';
import { $, sleep } from './ui.js';
import { mountLibrary } from './library.js';
import { COVERS } from './mock.js';

// ---------------------------------------------------------------- theme
const mq = matchMedia('(prefers-color-scheme: dark)');
export function applyTheme() {
  const m = S.settings.appearance;
  const dark = m === 'dark' || (m === 'system' && mq.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]').setAttribute('content', dark ? '#0B0C14' : '#F2F3FA');
}
mq.addEventListener('change', applyTheme);

// ---------------------------------------------------------------- open / close documents with a hero morph
let current = null;

export async function openDocument(item, srcEl) {
  if (current) return;
  current = { item };
  S.opened = item.id;
  patchItem(item.id, { lastOpened: Date.now() }, { silent: true });

  const root = $('#overlay-root');
  const layer = document.createElement('div');
  layer.className = 'doc-layer';
  layer.style.cssText = 'position:fixed;inset:0;z-index:50;opacity:0;transition:opacity .32s ease';
  root.appendChild(layer);

  const rect = srcEl ? srcEl.getBoundingClientRect() : null;
  const hero = rect ? makeHero(item, rect) : null;

  const mod = item.format === 'notebook' ? await import('./notebook.js') : await import('./reader.js');
  const view = await mod.mount(layer, itemById(item.id) || item, { onClose: () => close() });
  current.view = view; current.layer = layer;

  if (hero) {
    await morph(hero, rect, { left: 0, top: 0, width: innerWidth, height: innerHeight }, 14, 0, 460);
    layer.style.opacity = '1';
    await sleep(120);
    hero.remove();
  } else layer.style.opacity = '1';
}

function makeHero(item, rect) {
  const [c1, c2] = COVERS[item.cover] || COVERS.ocean;
  const h = document.createElement('div');
  h.className = 'hero';
  h.style.cssText = `--c1:${c1};--c2:${c2};left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px;border-radius:14px`;
  document.body.appendChild(h);
  return h;
}

function morph(el, from, to, r0, r1, ms) {
  const a = el.animate([
    { left: from.left + 'px', top: from.top + 'px', width: from.width + 'px', height: from.height + 'px', borderRadius: r0 + 'px' },
    { left: to.left + 'px', top: to.top + 'px', width: to.width + 'px', height: to.height + 'px', borderRadius: r1 + 'px' }
  ], { duration: ms, easing: 'cubic-bezier(.22,.9,.28,1)', fill: 'forwards' });
  return a.finished;
}

async function close() {
  if (!current || !current.layer) return;
  const { item, layer, view } = current;
  await view.destroy?.();
  layer.style.opacity = '0';
  await sleep(240);
  layer.remove();
  S.opened = null; current = null;
  // let the library refresh (progress rings etc.)
  const { emit } = await import('./store.js');
  emit();
  const target = document.querySelector(`[data-cover="${item.id}"]`);
  if (target) { target.animate([{ transform: 'perspective(700px) rotateY(-6deg) scale(1.06)' }, { transform: 'perspective(700px) rotateY(-6deg) scale(1)' }], { duration: 420, easing: 'cubic-bezier(.34,1.4,.5,1)' }); }
}

// ---------------------------------------------------------------- boot
(async function boot() {
  await init();
  applyTheme();
  subscribe(applyTheme);
  mountLibrary($('#app'));
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.search.includes('sw'))) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
})();
