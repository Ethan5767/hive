const { app, BrowserWindow, ipcMain, dialog, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const pty = require('node-pty');

const HOME = os.homedir();
const NEWWAVE = path.join(HOME, 'Desktop', 'neWwave').toLowerCase();
const rootsFile = () => path.join(app.getPath('userData'), 'roots.json');
const HIDDEN = new Set(['.git', '.DS_Store']);
const MAX_EDIT_BYTES = 1024 * 1024; // ponytail: editor is for small config files, not a full IDE

let win;
const ptys = new Map();
let nextId = 1;
const send = (...a) => { if (win && !win.isDestroyed()) win.webContents.send(...a); };
const killAll = () => { for (const p of ptys.values()) p.kill(); ptys.clear(); };

function createWindow() {
  win = new BrowserWindow({
    width: 1600, height: 1000, minWidth: 900, minHeight: 600,
    backgroundColor: '#111315',
    titleBarStyle: 'hiddenInset',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), plugins: true }, // plugins: Chromium's PDF viewer
  });
  win.loadFile(path.join(__dirname, 'index.html'));
  win.on('closed', () => { killAll(); win = null; });
}

ipcMain.handle('roots:get', () => {
  try { return JSON.parse(fs.readFileSync(rootsFile(), 'utf8')); } catch { return []; }
});
ipcMain.handle('roots:set', (_e, roots) => fs.writeFileSync(rootsFile(), JSON.stringify(roots)));
ipcMain.handle('roots:pick', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'multiSelections', 'createDirectory'] });
  return r.canceled ? [] : r.filePaths;
});

ipcMain.on('badge', (_e, n) => app.dock?.setBadge(n ? String(n) : ''));
ipcMain.on('win:focus', () => { win?.show(); app.focus({ steal: true }); });

// 5h / 7d limits per account: each ~/.claude* config dir gets hive-usage.json from ~/.claude/statusline.sh.
// ponytail: only as fresh as that account's last Claude Code statusline refresh.
ipcMain.handle('usage:get', async () => {
  const out = [];
  for (const d of (await fs.promises.readdir(HOME)).filter(n => /^\.claude(-|$)/.test(n)).sort()) {
    try {
      const rl = JSON.parse(await fs.promises.readFile(path.join(HOME, d, 'hive-usage.json'), 'utf8'));
      out.push({ name: d === '.claude' ? 'main' : d.slice(8), ...rl });
    } catch {}
  }
  return out;
});

ipcMain.handle('fs:list', async (_e, dir) => {
  const entries = await fs.promises.readdir(dir, { withFileTypes: true });
  return entries
    .filter(d => !HIDDEN.has(d.name))
    .map(d => ({ name: d.name, path: path.join(dir, d.name), dir: d.isDirectory() }))
    .sort((a, b) => (b.dir - a.dir) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
});

ipcMain.handle('fs:read', async (_e, file) => {
  const st = await fs.promises.stat(file);
  if (st.size > MAX_EDIT_BYTES) throw new Error('File is over 1 MB, too big for the quick editor.');
  const buf = await fs.promises.readFile(file);
  if (buf.includes(0)) throw new Error('This looks like a binary file, so it can’t be edited here.');
  return buf.toString('utf8');
});
ipcMain.handle('fs:write', (_e, file, text) => fs.promises.writeFile(file, text, 'utf8'));

ipcMain.handle('pty:spawn', (_e, cwd, cols, rows) => {
  const cmd = (cwd.toLowerCase() + path.sep).startsWith(NEWWAVE + path.sep) ? 'claude-newwave' : 'claude';
  // interactive login zsh so ~/.zshrc aliases (claude-newwave) exist; shell survives after claude exits
  const p = pty.spawn(process.env.SHELL || '/bin/zsh', ['-il'], {
    name: 'xterm-256color', cwd, cols, rows,
    env: { ...process.env, TERM: 'xterm-256color', COLORTERM: 'truecolor' },
  });
  const id = nextId++;
  ptys.set(id, p);
  p.onData(d => send('pty:data', id, d));
  p.onExit(({ exitCode }) => { ptys.delete(id); send('pty:exit', id, exitCode); });
  p.write(cmd + '\r');
  return { id, cmd };
});
ipcMain.on('pty:write', (_e, id, d) => ptys.get(id)?.write(d));
ipcMain.on('pty:resize', (_e, id, c, r) => { try { ptys.get(id)?.resize(c, r); } catch {} });
ipcMain.on('pty:kill', (_e, id) => { ptys.get(id)?.kill(); ptys.delete(id); });

// ⌘W closes the focused tile, never the window (the default menu's Close Window would kill every terminal)
Menu.setApplicationMenu(Menu.buildFromTemplate([
  { role: 'appMenu' }, { role: 'editMenu' }, { role: 'viewMenu' },
  { label: 'Window', submenu: [
    { id: 'close-tile', label: 'Close Tile', accelerator: 'CmdOrCtrl+W', click: () => send('tile:close') },
    { role: 'minimize' }, { role: 'zoom' }, { type: 'separator' }, { role: 'front' },
  ] },
]));

app.whenReady().then(createWindow);
app.on('before-quit', killAll);
app.on('window-all-closed', () => app.quit());
