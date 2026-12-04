// Sample library shown on first launch. Sample books are synthesized on demand (no files).
const DAY = 86400000;
const ago = d => Date.now() - d * DAY;

export const COVERS = {
  ocean: ['#3A7BD5', '#1B2F7A'], sunset: ['#FF9966', '#D6336C'], forest: ['#3FA66B', '#0F4C3A'],
  plum: ['#9D5CFF', '#3A1C8C'], slate: ['#6C7A96', '#2A3347'], ember: ['#FF6B4A', '#8A1F1F'],
  mint: ['#5FE0C0', '#1D7C88'], graphite: ['#555A66', '#15171C'], rose: ['#FF8FB1', '#A73B73']
};
export const FOLDER_COLORS = {
  blue: '#4C8DFF', purple: '#9B6BFF', pink: '#FF6FA8', orange: '#FF9A3D', green: '#39C07F', teal: '#2CC3C3', red: '#FF5A5F'
};
export const HL_COLORS = { yellow: '#FFE36B', green: '#9EE38C', blue: '#8CC7FF', pink: '#FFA6C8', purple: '#C7A8FF' };
export const INK_COLORS = { black: '#1A1C24', blue: '#2F6BFF', red: '#E5484D', green: '#24A36B', orange: '#F5821F' };

export const SAMPLE_FOLDERS = [
  { id: 'f-courses', name: 'Courses', color: 'blue', parentId: null },
  { id: 'f-design', name: 'Design Studio', color: 'purple', parentId: 'f-courses' },
  { id: 'f-cogsci', name: 'Cognitive Science', color: 'teal', parentId: 'f-courses' },
  { id: 'f-research', name: 'Research', color: 'orange', parentId: null },
  { id: 'f-fiction', name: 'Fiction', color: 'pink', parentId: null },
  { id: 'f-personal', name: 'Personal', color: 'green', parentId: null }
];

export function spreadChapters(titles, pageCount) {
  const step = Math.max(1, Math.floor(pageCount / titles.length));
  return titles.map((title, i) => ({ title, start: Math.min(i * step, pageCount - 1) }));
}

function book(id, o) {
  return Object.assign({
    id, source: 'sample', author: '', folderId: null, tags: [], progress: 0, fav: false, lastOpened: ago(1),
    pageCount: 1, chapters: [], genre: 'design', paper: 'lined', lastPage: 0, addedAt: Date.now()
  }, o);
}

export const SAMPLE_ITEMS = [
  book('s-attention', {
    title: 'A Field Guide to Attention', author: 'Dr. Lena Voss', format: 'epub', cover: 'plum', folderId: 'f-cogsci',
    tags: ['psychology', 'to-read'], progress: 14 / 240, fav: true, lastOpened: ago(0.1), pageCount: 240, genre: 'science', lastPage: 13,
    chapters: spreadChapters(['Where Your Mind Goes', 'The Attention Budget', 'Noticing and Not Noticing', 'Switching Costs', 'Habits of Focus', 'Sleep, Memory and Mood', 'Designing for Attention', 'A Practical Epilogue'], 240)
  }),
  book('s-interfaces', {
    title: 'The Shape of Interfaces', author: 'Mara Ellison', format: 'pdf', cover: 'ocean', folderId: 'f-design',
    tags: ['design', 'reference'], progress: 0.42, fav: true, lastOpened: ago(0.5), pageCount: 312, genre: 'design', lastPage: 130,
    chapters: spreadChapters(['Seeing Hierarchy', 'Space and Rhythm', 'Type as Interface', 'Motion with Meaning', 'Materials and Depth', 'Touch and Gesture', 'Systems of Components', 'Testing the Feel'], 312)
  }),
  book('s-quiet', {
    title: 'Quiet Machines', author: 'Idris Okafor', format: 'epub', cover: 'slate', folderId: 'f-fiction',
    tags: ['fiction'], progress: 0.68, lastOpened: ago(2), pageCount: 286, genre: 'fiction', lastPage: 194,
    chapters: spreadChapters(['The Hum Beneath', 'Ferry in the Fog', 'A Letter Unsent', 'Counting Stairs', 'The Clockmaker', 'Breakwater', 'Lamplight', 'What the City Remembers'], 286)
  }),
  book('s-honesty', {
    title: 'Material Honesty', author: 'Tomás Rivera', format: 'pdf', cover: 'ember', folderId: 'f-design',
    tags: ['design'], progress: 0.9, lastOpened: ago(4), pageCount: 96, genre: 'design', lastPage: 86,
    chapters: spreadChapters(['Glass and Paper', 'Light as Material', 'Weight and Shadow', 'Honest Edges', 'Closing Notes'], 96)
  }),
  book('s-lanterns', {
    title: 'Lanterns Over Harbor City', author: 'Sofia Marchetti', format: 'epub', cover: 'sunset', folderId: 'f-fiction',
    tags: ['fiction'], progress: 1, fav: true, lastOpened: ago(9), pageCount: 410, genre: 'fiction', lastPage: 409,
    chapters: spreadChapters(['Arrivals', 'The Night Market', 'Salt and Smoke', 'Two Letters', 'The Long Tide', 'Lanterns', 'Departures'], 410)
  }),
  book('s-neural', {
    title: 'Neural Pathways, Plainly', author: 'Prof. Ayumi Tanaka', format: 'pdf', cover: 'mint', folderId: 'f-research',
    tags: ['psychology', 'reference'], progress: 0.25, lastOpened: ago(6), pageCount: 354, genre: 'science', lastPage: 88,
    chapters: spreadChapters(['Signals and Circuits', 'Predictive Minds', 'Reward and Curiosity', 'Learning to Read', 'Memory Consolidation', 'Emotion and Salience', 'Measuring Minds'], 354)
  }),
  book('s-systems', {
    title: 'Systems Thinking for Makers', author: 'Jon Albright', format: 'pdf', cover: 'forest', folderId: 'f-research',
    tags: ['to-read'], progress: 0, lastOpened: ago(20), pageCount: 188, genre: 'business',
    chapters: spreadChapters(['Loops and Delays', 'Stocks and Flows', 'Leverage Points', 'Teams as Systems', 'Making Change Stick'], 188)
  }),
  book('s-quarter', {
    title: 'The Long Quarter', author: 'Priya Nair', format: 'epub', cover: 'graphite', folderId: 'f-personal',
    tags: ['reference'], progress: 0.55, lastOpened: ago(3), pageCount: 264, genre: 'business', lastPage: 145,
    chapters: spreadChapters(['Setting the Bet', 'Clarity of Purpose', 'Handoffs', 'Small Experiments', 'Scaling Culture', 'Reading the Metrics'], 264)
  }),
  book('s-nb-hci', { title: 'HCI 5200 — Lecture Notes', format: 'notebook', cover: 'ocean', folderId: 'f-design', tags: ['design'], fav: true, lastOpened: ago(0.3), pageCount: 3, paper: 'lined', seedKind: 'lecture' }),
  book('s-nb-sketch', { title: 'Sketchbook', format: 'notebook', cover: 'rose', folderId: 'f-personal', tags: ['design'], lastOpened: ago(1), pageCount: 3, paper: 'blank', seedKind: 'sketch' }),
  book('s-nb-log', { title: 'Research Log', format: 'notebook', cover: 'forest', folderId: 'f-research', tags: ['psychology'], lastOpened: ago(5), pageCount: 3, paper: 'dots', seedKind: 'log' }),
  book('s-nb-plan', { title: 'Weekly Planner', format: 'notebook', cover: 'graphite', folderId: 'f-personal', lastOpened: ago(7), pageCount: 3, paper: 'grid', seedKind: 'planner' }),
  book('s-nb-journal', { title: 'Reading Journal', format: 'notebook', cover: 'plum', folderId: 'f-cogsci', tags: ['to-read'], fav: true, lastOpened: ago(2.5), pageCount: 3, paper: 'lined', seedKind: 'journal' })
];

// ---------------------------------------------------------------- page text generator
const BANKS = {
  design: [
    'Every interface is an argument about what matters, and the first thing a person sees is the first thing you chose to say.',
    "Good hierarchy is generosity: it spends the designer's effort so the reader does not have to spend theirs.",
    'Whitespace is not empty space; it is the pause that gives the surrounding elements their meaning.',
    'When a control looks like it can be pressed, people press it, and when it does not respond they quietly lose trust.',
    'Consistency is less about sameness than about teaching a pattern once and honoring it everywhere.',
    'Motion should explain, never decorate, showing where something came from and where it has gone.',
    'Translucency lets context bleed through a surface, reminding us that the interface sits on top of something real.',
    'The best defaults are invisible, because they match what most people would have chosen anyway.',
    'A prototype is a question asked in the cheapest material that can still answer it.',
    'Typography carries tone before a single word is read, and a careful typeface sets the temperature of the page.',
    'Constraints are the quiet collaborators of design, narrowing an impossible field into a handful of honest decisions.',
    'Feedback closes the loop; without it every action is a small act of faith.',
    'Designing for touch means respecting the hand, its reach, its tremor and its impatience.',
    'Accessibility is not a layer added at the end but the proof that the structure underneath is sound.'
  ],
  fiction: [
    'The harbor lights came on one by one, as if the city were remembering itself slowly.',
    'She kept the letter folded in her coat for three weeks before she admitted she already knew what it said.',
    'Rain had been falling since morning, soft and patient, the sort that asks nothing of the people it falls on.',
    'Somewhere below the floorboards the old machine hummed a tune nobody had taught it.',
    'He had learned that silence could be answered, but only by someone willing to listen for a very long time.',
    'The market smelled of cardamom and wet stone, and for a moment the whole street felt like a held breath.',
    'Nobody on the ferry spoke of the fog, which was how everyone knew that it mattered.',
    'She counted the stairs as she climbed, a habit from childhood that had outlived every reason for it.',
    "The clockmaker's hands moved with the unhurried confidence of someone who had never once been late.",
    'Out past the breakwater the water turned the color of old pewter, and the gulls fell quiet all at once.',
    'They had agreed to meet at the end of the pier, though neither remembered who had suggested it.',
    'The lamp flickered, steadied, and cast a small, stubborn circle of gold across the table.',
    'Memory, she thought, was less a record than a room you furnished differently each time you walked in.',
    'By evening the quiet machines had stopped, and the city seemed to lean in and wait.'
  ],
  science: [
    'Attention is not a spotlight but a budget, spent continuously and mostly without our noticing.',
    'Working memory holds only a handful of items at once, which is why a cluttered page can feel exhausting before any thinking begins.',
    'Novelty captures the gaze within a few hundred milliseconds, long before deliberate thought has a chance to object.',
    'In one classic experiment, participants counting passes of a ball failed to notice a figure in a costume crossing the scene.',
    'Switching between tasks carries a measurable cost, and the cost grows with the difficulty of the task being left behind.',
    'Sleep consolidates what the day has gathered, replaying fragments until the important ones are stored and the rest let go.',
    'The brain predicts far more than it perceives, correcting those predictions only when the world insists.',
    'Curiosity appears to recruit the same circuits that anticipate reward, which may explain why learning can feel like appetite.',
    'Spaced repetition exploits the forgetting curve, scheduling review at the moment a memory is about to fade.',
    'Emotion tags experience with importance, so that what moves us is remembered better than what merely informs us.',
    'Habits form when a cue, a routine and a reward repeat often enough to bypass deliberate choice.',
    'Reading is a recent invention, and the circuits that support it were borrowed from older skills such as recognizing faces and tools.',
    'Fatigue narrows attention in predictable ways, trading breadth of awareness for a brittle kind of focus.',
    'Careful measurement often reveals that intuition is right about the direction of an effect and wrong about its size.'
  ],
  business: [
    'Strategy is mostly the discipline of deciding what not to do, and then doing the remaining things unusually well.',
    "A team's speed is set less by how fast its members work than by how rarely they must wait for one another.",
    'Metrics are lenses, not mirrors; each one brings something into focus by blurring everything else.',
    'The cheapest time to change a plan is before anyone has become proud of it.',
    'Customers rarely buy a product; they hire it to make some stubborn part of their day a little easier.',
    'Trust compounds slowly and collapses quickly, which is why the boring promises matter most.',
    'Good meetings end with a name beside every decision and a date beside every name.',
    'Systems drift toward whatever they reward, regardless of what their designers say they value.',
    'Feedback delayed is feedback diluted, and a lesson that arrives a quarter late is mostly a history.',
    'Small experiments are how large organizations remember how to learn.',
    'Scale amplifies whatever is already there, so fix the culture before you multiply it.',
    'The long quarter teaches patience: results arrive in the order of habits, not in the order of effort.',
    'Clarity of purpose lets a team say yes quickly and no kindly.',
    'Every handoff is a small translation, and every translation loses a little of the original intent.'
  ]
};
const FIGURES = [
  'Hierarchy of attention across a single screen', 'Relationship between effort and perceived value',
  'A prototype at three levels of fidelity', 'Feedback loops in everyday systems', 'Spacing scale used throughout the examples'
];

function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Deterministic page content for a sample book. page is zero-based. */
export function samplePage(item, page) {
  const chapters = item.chapters;
  let ci = 0;
  for (let i = 0; i < chapters.length; i++) if (chapters[i].start <= page) ci = i;
  const ch = chapters[ci] || { title: item.title, start: 0 };
  const isStart = chapters.length > 0 && ch.start === page;
  const r = rng(hash(item.title) + (page + 1) * 7919);
  const bank = BANKS[item.genre] || BANKS.design;
  const count = isStart ? 2 : item.format === 'pdf' ? 3 : 4;
  const paragraphs = [];
  for (let i = 0; i < count; i++) {
    const n = 3 + Math.floor(r() * 2);
    const start = Math.floor(r() * bank.length);
    paragraphs.push(Array.from({ length: n }, (_, k) => bank[(start + k * 3) % bank.length]).join(' '));
  }
  const figure = item.format === 'pdf' && page % 5 === 3 ? `Figure ${ci + 1}.${page % 7 + 1} — ${FIGURES[(page + ci) % FIGURES.length]}` : null;
  return { page, chapterIndex: ci, chapterTitle: ch.title, isStart, paragraphs, figure };
}

export function sampleSearch(item, query) {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const hits = [];
  for (let p = 0; p < item.pageCount; p++) {
    const c = samplePage(item, p);
    for (let i = 0; i < c.paragraphs.length; i++) {
      const sentences = c.paragraphs[i].split(/(?<=[.;:!?])\s+/);
      const s = sentences.find(x => x.toLowerCase().includes(q));
      if (s) { hits.push({ page: p, para: i, snippet: s, chapter: c.chapterTitle }); if (hits.length >= 40) return hits; }
    }
  }
  return hits;
}

export function sampleHighlights(item) {
  if (item.format === 'notebook' || item.source !== 'sample' || !(item.progress > 0)) return [];
  const specs = [[2, 0, 'yellow', null], [5, 1, 'blue', 'Revisit this for the studio critique.'], [9, 0, 'pink', null], [item.lastPage, 1, 'green', 'Compare with the chapter 4 examples.']];
  const seen = new Set(); const out = [];
  for (const [page, para, color, note] of specs) {
    if (page >= item.pageCount || seen.has(page * 100 + para)) continue;
    seen.add(page * 100 + para);
    const text = samplePage(item, page).paragraphs[para];
    if (!text) continue;
    const first = text.split(/(?<=[.;:!?])\s+/)[0];
    out.push({ id: `h-${item.id}-${page}-${para}`, page, para, start: 0, end: first.length, text: first, color, note, date: Date.now() });
  }
  return out;
}

export function sampleBookmarks(item) {
  if (item.format === 'notebook' || item.source !== 'sample' || !(item.progress > 0)) return [];
  return [Math.min(6, item.pageCount - 1), Math.max(0, item.lastPage - 3)].map(p => ({ key: p, page: p, label: `Page ${p + 1}` }));
}

// ---------------------------------------------------------------- notebook seeds
export function notebookSeed(kind) {
  const T = (x, y, w, text, size = 20, bold = false) => ({ id: 't' + Math.random().toString(36).slice(2, 8), x, y, w, text, size, bold });
  const wave = (x1, y1, x2, y2, color, width = 3) => {
    const pts = []; for (let i = 0; i <= 60; i++) { const t = i / 60; pts.push([x1 + (x2 - x1) * t, y1 + (y2 - y1) * t + Math.sin(t * Math.PI * 6) * 2.5, 0.5]); }
    return { id: 's' + Math.random().toString(36).slice(2, 8), tool: 'pen', color, width, pts };
  };
  const ellipse = (cx, cy, rx, ry, color, width = 3) => {
    const pts = []; for (let i = 0; i <= 72; i++) { const a = i / 72 * Math.PI * 2.15; pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, 0.5]); }
    return { id: 's' + Math.random().toString(36).slice(2, 8), tool: 'pen', color, width, pts };
  };
  switch (kind) {
    case 'lecture': return [
      { texts: [T(96, 50, 620, 'Lecture 4 — Cognitive Load', 34, true), T(96, 140, 640, '• Intrinsic vs. extraneous load\n• Chunking reduces working-memory strain\n• Worked examples beat pure problem solving\n• Progressive disclosure = managing load', 22), T(96, 420, 620, 'Q: How does this change how we design onboarding?', 21)], strokes: [wave(96, 100, 560, 103, INK_COLORS.blue), ellipse(250, 196, 140, 22, INK_COLORS.red)] },
      { texts: [T(96, 50, 620, 'Studio critique — checklist', 32, true), T(96, 140, 620, '☐ Clear hierarchy on first screen\n☐ Touch targets ≥ 44pt\n☐ Motion explains, not decorates', 22)], strokes: [] },
      { texts: [], strokes: [] }];
    case 'log': return [
      { texts: [T(80, 50, 620, 'Experiment 12 — Reading Speed', 32, true), T(80, 130, 620, 'n = 24 participants\nSerif vs. sans, 3 font sizes\nHypothesis: serif improves sustained reading', 21)], strokes: [wave(80, 104, 560, 106, INK_COLORS.green), { id: 'sa1', tool: 'pen', color: INK_COLORS.black, width: 3, pts: [[140, 480, .5], [140, 330, .5]] }, { id: 'sa2', tool: 'pen', color: INK_COLORS.black, width: 3, pts: [[140, 480, .5], [520, 480, .5]] }] },
      { texts: [], strokes: [] }, { texts: [], strokes: [] }];
    case 'planner': return [
      { texts: [T(70, 44, 600, 'Week of Dec 8', 34, true), T(70, 126, 600, 'Mon — Studio critique prep\nTue — Read chapters 3–4\nWed — Prototype review\nThu — Writing block\nFri — Demo + retro', 22)], strokes: [] },
      { texts: [], strokes: [] }, { texts: [], strokes: [] }];
    case 'sketch': return [
      { texts: [T(70, 44, 500, 'Glass UI ideas', 30, true)], strokes: [ellipse(270, 300, 120, 120, INK_COLORS.blue, 4), ellipse(400, 350, 90, 90, INK_COLORS.red, 4), wave(100, 560, 620, 548, INK_COLORS.black, 4)] },
      { texts: [], strokes: [] }, { texts: [], strokes: [] }];
    case 'journal': return [
      { texts: [T(96, 50, 620, 'Reading Journal', 34, true), T(96, 140, 640, 'A Field Guide to Attention\n“Attention is not a spotlight but a budget.”\nThought: map this to notification design.', 22)], strokes: [] },
      { texts: [], strokes: [] }, { texts: [], strokes: [] }];
    default: return [];
  }
}
