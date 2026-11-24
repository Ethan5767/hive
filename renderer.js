const PER_PAGE = 6;
const $ = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const basename = p => p.split('/').filter(Boolean).pop() || p;
const tildify = p => p.replace(/^\/Users\/[^/]+/, '~');

const I = {
  chev: '<svg class="chev" viewBox="0 0 16 16"><path d="M6 4l4 4-4 4"/></svg>',
  folder: '<svg class="ico" viewBox="0 0 16 16"><path d="M2 4.5V12a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1H8L6.5 3.5H3a1 1 0 0 0-1 1Z"/></svg>',
  file: '<svg class="ico" viewBox="0 0 16 16"><path d="M9 2H4.5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1V5.5L9 2Z"/><path d="M9 2v3.5h3.5"/></svg>',
  key: '<svg class="ico" viewBox="0 0 16 16"><circle cx="5.5" cy="10.5" r="2.5"/><path d="M7.3 8.7 13 3M11 5l1.5 1.5"/></svg>',
  plus: '<svg viewBox="0 0 16 16"><path d="M8 3.5v9M3.5 8h9"/></svg>',
  x: '<svg viewBox="0 0 16 16"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>',
};

const isEnv = n => /^\.env/i.test(n) || /\.env$/i.test(n);

/* ---------------- explorer ---------------- */
const treeEl = document.getElementById('tree');
let roots = [];
let selectedRow = null;

async function saveRoots() { await api.setRoots(roots); }

async function addRoots() {
  const picked = await api.pickFolders();
  for (const p of picked) if (!roots.includes(p)) roots.push(p);
  if (picked.length) { await saveRoots(); renderRoots(); }
}
document.getElementById('add-root').onclick = addRoots;

function renderRoots() {
  treeEl.innerHTML = '';
  if (!roots.length) {
    const empty = $('div', 'tree-empty', 'Add the folders you work in. Hover any folder and press <b>+</b> to open Claude Code there.<br>');
    const b = $('button', 'btn primary', 'Add folder');
    b.onclick = addRoots;
    empty.append(b);
    treeEl.append(empty);
    return;
  }
  for (const r of roots) treeEl.append(...makeNode({ name: basename(r), path: r, dir: true }, 0, true));
}

function makeNode(entry, depth, isRoot = false) {
  const row = $('div', 'row' + (entry.dir ? ' dir' : '') + (isRoot ? ' root' : '') +
    (entry.name.startsWith('.') ? ' dotfile' : '') + (!entry.dir && isEnv(entry.name) ? ' env' : ''));
  row.style.setProperty('--depth', depth);
  row.setAttribute('role', 'treeitem');
  row.title = tildify(entry.path);
  row.innerHTML = (entry.dir ? I.chev : I.chev.replace('class="chev"', 'class="chev blank"')) +
    (entry.dir ? I.folder : isEnv(entry.name) ? I.key : I.file) +
    `<span class="name"></span>`;
  row.querySelector('.name').textContent = entry.name;

  const select = () => { selectedRow?.classList.remove('selected'); row.classList.add('selected'); selectedRow = row; };

  if (!entry.dir) {
    row.onclick = () => { select(); openFile(entry.path); };
    return [row];
  }

  const acts = $('span', 'acts');
  const nt = $('button', 'icon-btn new-term', I.plus);
  nt.title = 'New Claude Code terminal here';
  nt.onclick = e => { e.stopPropagation(); openTerminal(entry.path); };
  acts.append(nt);
  if (isRoot) {
    const rm = $('button', 'icon-btn remove', I.x);
    rm.title = 'Remove from sidebar';
    rm.onclick = async e => { e.stopPropagation(); roots = roots.filter(r => r !== entry.path); await saveRoots(); renderRoots(); };
    acts.append(rm);
  }
  row.append(acts);

  const kids = $('div');
  kids.setAttribute('role', 'group');
  kids.hidden = true;
  let loaded = false;
  row.onclick = async () => {
    select();
    const open = !row.classList.contains('open');
    row.classList.toggle('open', open);
    kids.hidden = !open;
    if (open && !loaded) {
      loaded = true;
      try {
        const list = await api.list(entry.path);
        for (const c of list) kids.append(...makeNode(c, depth + 1));
        if (!list.length) kids.append(Object.assign($('div', 'row'), { textContent: 'Empty', style: `--depth:${depth + 1};padding-left:calc(34px + ${depth + 1} * 12px);color:var(--faint);cursor:default` }));
      } catch (err) {
        loaded = false;
        kids.append(Object.assign($('div', 'row'), { textContent: 'Can’t read this folder', style: `padding-left:calc(34px + ${depth + 1} * 12px);color:var(--err)` }));
      }
    }
  };
  return [row, kids];
}

/* ---------------- tiles ---------------- */
const pagesEl = document.getElementById('pages');
const railEl = document.getElementById('rail');
const tiles = [];
const byPty = new Map();
const early = new Map(); // pty data that arrives before spawn() resolves
let focused = null;

const XTERM_THEME = {
  background: '#0c0e10', foreground: '#d9dcdf', cursor: '#e3a957', cursorAccent: '#0c0e10',
  selectionBackground: 'rgba(227,169,87,.35)',
  black: '#1b1f23', brightBlack: '#5d646a', red: '#e5736b', brightRed: '#f0918a',
  green: '#6cc28a', brightGreen: '#8fd6a6', yellow: '#e3a957', brightYellow: '#f0c27f',
  blue: '#6fa8dc', brightBlue: '#93c0ea', magenta: '#c08ad8', brightMagenta: '#d4a9e6',
  cyan: '#62bfc0', brightCyan: '#8ad6d6', white: '#d9dcdf', brightWhite: '#ffffff',
};

function makeTile(title, sub) {
  const el = $('section', 'tile');
  const head = $('header', 'tile-head', `<span class="dot"></span><span class="tile-title"></span><span class="tile-sub"></span>`);
  head.querySelector('.tile-title').textContent = title;
  head.querySelector('.tile-sub').textContent = sub;
  el.append(head);
  return { el, head };
}

function setFocus(t) {
  if (focused === t) return;
  focused?.el.classList.remove('focused');
  focused = t;
  t?.el.classList.add('focused');
  if (t?.kind === 'term') Office.showRoomOf(t);
}

function addCloseButton(t, needsConfirm, onClose) {
  const b = $('button', 'icon-btn', I.x);
  b.title = 'Close (⌘W)';
  t.closeBtn = b;
  let timer;
  b.onclick = e => {
    e.stopPropagation();
    if (needsConfirm() && !b.classList.contains('confirm')) {
      b.classList.add('confirm'); b.textContent = 'Close?';
      timer = setTimeout(() => { b.classList.remove('confirm'); b.innerHTML = I.x; }, 2500);
      return;
    }
    clearTimeout(timer);
    onClose();
    removeTile(t);
  };
  t.head.append(b);
}

async function openTerminal(cwd) {
  const { el, head } = makeTile(basename(cwd), tildify(cwd));
  const box = $('div', 'term');
  el.append(box);
  const t = { kind: 'term', el, head, cwd, alive: true };
  tiles.push(t);
  layout(t);

  const term = new Terminal({
    fontFamily: '"SF Mono", Menlo, monospace', fontSize: 12, lineHeight: 1.15,
    cursorBlink: true, scrollback: 10000, theme: XTERM_THEME, macOptionIsMeta: true,
  });
  const fit = new FitAddon.FitAddon();
  term.loadAddon(fit);
  term.open(box);
  fit.fit();
  t.term = term;

  const { id, cmd } = await api.spawn(cwd, term.cols, term.rows);
  t.id = id;
  head.querySelector('.tile-sub').textContent = `${cmd} · ${tildify(cwd)}`;
  byPty.set(id, t);
  if (early.has(id)) { term.write(early.get(id)); early.delete(id); }
  if (t.closed) { api.ptyKill(id); return; }

  term.onData(d => { t.lastInput = Date.now(); api.ptyWrite(id, d); });
  term.onTitleChange(s => { s = s.replace(/^[^\p{L}\p{N}]+/u, '').trim(); t.title = /^claude( code)?$/i.test(s) ? '' : s; });
  term.onResize(({ cols, rows }) => api.ptyResize(id, cols, rows));
  let raf;
  t.ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => box.offsetParent && fit.fit()); });
  t.ro.observe(box);
  term.textarea?.addEventListener('focus', () => setFocus(t));
  el.addEventListener('mousedown', () => setFocus(t));

  addCloseButton(t, () => t.alive, () => { api.ptyKill(id); });
  setFocus(t);
  term.focus();
}

api.onData((id, d) => {
  const t = byPty.get(id);
  if (t) {
    t.term.write(d);
    if (Date.now() - (t.lastInput || 0) > 300) t.lastData = Date.now(); // ponytail: echo window, not exact
  }
  else early.set(id, (early.get(id) || '') + d);
});
api.onExit(id => {
  const t = byPty.get(id);
  if (!t) return;
  t.alive = false;
  t.el.classList.add('exited');
  t.el.classList.remove('working', 'waiting', 'done');
  t.term.write('\r\n\x1b[90m[shell exited]\x1b[0m\r\n');
});

async function openFile(path) {
  const existing = tiles.find(t => t.kind === 'file' && t.path === path);
  if (existing) { focusTile(existing); return; }

  const { el, head } = makeTile(basename(path), tildify(path));
  const t = { kind: 'file', el, head, path, dirty: false };
  tiles.push(t);

  if (/\.pdf$/i.test(path)) {
    const frame = $('iframe', 'pdf');
    frame.src = 'file://' + path.split('/').map(encodeURIComponent).join('/');
    t.frame = frame;
    el.append(frame);
    addCloseButton(t, () => false, () => {});
    el.addEventListener('mousedown', () => setFocus(t));
    el.addEventListener('focusin', () => setFocus(t));
    layout(t);
    setFocus(t);
    return;
  }

  const save = $('button', 'icon-btn save', 'Save');
  save.title = 'Save (⌘S)';
  head.append(save);
  addCloseButton(t, () => t.dirty, () => {});
  el.addEventListener('mousedown', () => setFocus(t));
  layout(t);
  setFocus(t);

  let text;
  try { text = await api.read(path); }
  catch (err) {
    save.remove();
    el.append(Object.assign($('div', 'tile-error'), { textContent: err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') }));
    return;
  }
  const ta = $('textarea', 'editor');
  ta.spellcheck = false;
  ta.value = text;
  t.ta = ta;
  el.append(ta);

  const setDirty = d => { t.dirty = d; el.classList.toggle('dirty', d); };
  const doSave = async () => {
    try { await api.write(path, ta.value); text = ta.value; setDirty(false); }
    catch (err) { save.textContent = 'Save failed'; setTimeout(() => (save.textContent = 'Save'), 2500); }
  };
  ta.addEventListener('input', () => setDirty(ta.value !== text));
  ta.addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.key === 's') { e.preventDefault(); doSave(); }
    if (e.key === 'Tab') { e.preventDefault(); ta.setRangeText('  ', ta.selectionStart, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input')); }
  });
  ta.addEventListener('focus', () => setFocus(t));
  save.onclick = doSave;
  ta.focus();
}

function removeTile(t) {
  t.closed = true;
  t.ro?.disconnect();
  t.term?.dispose();
  if (t.id) byPty.delete(t.id);
  tiles.splice(tiles.indexOf(t), 1);
  if (focused === t) focused = null;
  layout();
}

/* ---------------- layout: pages of 3×2, scroll down for more ---------------- */
function layout(scrollTo) {
  const pages = Math.ceil(tiles.length / PER_PAGE);
  // reuse page elements so xterm DOM is moved, not rebuilt
  const pageEls = [...pagesEl.querySelectorAll('.page')];
  pagesEl.querySelector('.grid-empty')?.remove();
  while (pageEls.length < pages) { const p = $('div', 'page'); pagesEl.append(p); pageEls.push(p); }
  tiles.forEach((t, i) => { const p = pageEls[Math.floor(i / PER_PAGE)]; if (t.el.parentNode !== p || t.el !== p.children[i % PER_PAGE]) p.insertBefore(t.el, p.children[i % PER_PAGE] || null); });
  pageEls.slice(pages).forEach(p => p.remove());
  // fill the screen: 1 → full, 2 → halves, 3 → thirds, 4 → 2×2, 5–6 → 3×2
  pageEls.slice(0, pages).forEach(p => {
    const n = p.children.length, cols = n === 4 ? 2 : Math.min(n, 3), rows = n > 3 ? 2 : 1;
    p.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
    p.style.gridTemplateRows = `repeat(${rows}, minmax(0, 1fr))`;
  });
  syncOffice();

  if (!tiles.length) {
    pagesEl.append($('div', 'grid-empty',
      `<strong>No terminals open</strong><span>Press <span class="plus-chip">${I.plus}</span> next to a folder to start Claude Code there.</span><span>Click any file, like a <code>.env</code>, to edit it here.</span>`));
  }

  railEl.innerHTML = '';
  pagesEl.parentNode.classList.toggle('multi', pages > 1);
  if (pages > 1) for (let i = 0; i < pages; i++) {
    const b = $('button');
    b.title = `Page ${i + 1}`;
    b.setAttribute('aria-label', `Page ${i + 1}`);
    b.onclick = () => pagesEl.scrollTo({ top: i * pagesEl.clientHeight });
    railEl.append(b);
  }
  if (scrollTo) scrollToTile(scrollTo); else syncRail();
}

function scrollToTile(t) {
  const page = Math.floor(tiles.indexOf(t) / PER_PAGE);
  pagesEl.scrollTo({ top: page * pagesEl.clientHeight });
  syncRail(page);
}

function syncRail(page = Math.round(pagesEl.scrollTop / Math.max(1, pagesEl.clientHeight))) {
  [...railEl.children].forEach((b, i) => b.classList.toggle('on', i === page));
}
pagesEl.addEventListener('scroll', () => syncRail(), { passive: true });

/* ---------------- office ---------------- */
const ACTIVE_MS = 1500;
let badge = 0;
function syncOffice() {
  const now = Date.now(), agents = [];
  let waiting = 0;
  for (const t of tiles) {
    if (t.kind !== 'term' || t.alive === false) continue;
    const status = t.term && agentStatus(t), wait = !!status?.wait;
    const working = !wait && now - (t.lastData || 0) < ACTIVE_MS;
    if (t.working && !working && !wait && focused !== t) t.done = true; // finished while you were elsewhere
    if (working || wait || focused === t) t.done = false;
    if (wait && !t.wait) notifyWait(t);
    t.working = working; t.wait = wait;
    t.el.classList.toggle('working', working);
    t.el.classList.toggle('waiting', wait);
    t.el.classList.toggle('done', t.done);
    waiting += wait;
    agents.push({ key: t, active: working, status });
  }
  Office.sync(agents);
  if (waiting !== badge) api.setBadge(badge = waiting);
}

function notifyWait(t) {
  if (document.hasFocus() && focused === t) return;
  const n = new Notification(`${basename(t.cwd)} needs your OK`, { body: 'Claude Code is waiting on a permission prompt.' });
  n.onclick = () => { api.focusWindow(); focusTile(t); };
}

// What is this Claude Code session doing? Read it off the bottom of the terminal.
// ponytail: scrapes Claude Code's screen (⏺ tool lines, ✻ spinner, permission prompt); breaks if its UI text changes.
function agentStatus(t) {
  const b = t.term.buffer.active;
  let spin = null;
  for (let i = b.length - 1, n = 0; i >= 0 && n < 60; i--, n++) {
    const s = b.getLine(i)?.translateToString(true).trim();
    if (!s) continue;
    if (n < 25 && /Do you want to /.test(s)) return { text: 'Needs your OK', wait: true };
    const m = s.match(/^[⏺●]\s*(.+)/);
    if (m) return { text: describeStep(m[1]) };
    spin ??= s.match(/^[·✢✳✶✻✽*]\s+([A-Z][\w'-]*…)/)?.[1];
  }
  return spin ? { text: spin } : t.title ? { text: t.title } : null;
}

function describeStep(s) {
  const m = s.match(/^([A-Z][\w ]*[A-Za-z])\((.*?)\)?$/);
  if (!m) return s; // Claude talking: show what it said
  const [, name, arg] = m;
  const file = basename(arg.replace(/["']/g, '').split(/[\s,]/)[0] || '');
  if (name === 'Read') return `Reading ${file}`;
  if (/^(Edit|Update|MultiEdit)$/.test(name)) return `Editing ${file}`;
  if (/^(Write|Create)$/.test(name)) return `Writing ${file}`;
  if (name === 'Bash') return `Running ${arg.split(/\s+/).slice(0, 3).join(' ')}`;
  if (/^(Grep|Glob|Search|List)$/.test(name)) return 'Searching code';
  if (/Fetch/.test(name)) return 'Fetching web content';
  if (/Web ?Search/.test(name)) return 'Searching the web';
  if (/^(Task|Agent)$/.test(name)) return 'Briefing a subagent';
  return name;
}
Office.mount(document.getElementById('office'), focusTile);
setInterval(syncOffice, 400);

function focusTile(t) { scrollToTile(t); setFocus(t); (t.term || t.ta || t.frame)?.focus(); }

/* ---------------- keys: ⌘1–9 jump to a tile, ⌘W closes the focused one (sent from main) ---------------- */
window.addEventListener('keydown', e => {
  if (!e.metaKey || e.altKey || e.ctrlKey || e.shiftKey || !/^[1-9]$/.test(e.key)) return;
  const t = tiles[e.key - 1];
  if (!t) return;
  e.preventDefault(); e.stopPropagation();
  focusTile(t);
}, true);
api.onCloseTile(() => focused?.closeBtn?.click());

/* ---------------- usage: 5h / 7d per account, above the office ---------------- */
const usageEl = document.getElementById('usage');
function pct(limit) {
  if (!limit || limit.used_percentage == null) return null;
  const r = limit.resets_at, at = typeof r === 'number' ? r * 1000 : Date.parse(r);
  return at < Date.now() ? 0 : Math.round(limit.used_percentage); // window already reset
}
async function showUsage() {
  let list = [];
  try { list = await api.usage(); } catch {}
  usageEl.innerHTML = '';
  for (const a of list) {
    const row = $('div', 'usage-row');
    row.append(Object.assign($('span', 'usage-name'), { textContent: a.name }));
    for (const [label, limit] of [['5h', a.five_hour], ['7d', a.seven_day]]) {
      const v = pct(limit);
      const cell = $('span', 'usage-val' + (v >= 90 ? ' hot' : v >= 70 ? ' warm' : ''));
      cell.textContent = `${label} ${v == null ? '–' : v + '%'}`;
      row.append(cell);
    }
    usageEl.append(row);
  }
}
showUsage();
setInterval(showUsage, 30000);

/* ---------------- boot ---------------- */
(async () => {
  roots = await api.getRoots();
  renderRoots();
  layout();
})();
