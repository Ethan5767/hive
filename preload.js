const { contextBridge, ipcRenderer: ipc } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getRoots: () => ipc.invoke('roots:get'),
  setRoots: r => ipc.invoke('roots:set', r),
  pickFolders: () => ipc.invoke('roots:pick'),
  list: dir => ipc.invoke('fs:list', dir),
  read: f => ipc.invoke('fs:read', f),
  write: (f, t) => ipc.invoke('fs:write', f, t),
  spawn: (cwd, cols, rows) => ipc.invoke('pty:spawn', cwd, cols, rows),
  ptyWrite: (id, d) => ipc.send('pty:write', id, d),
  ptyResize: (id, c, r) => ipc.send('pty:resize', id, c, r),
  ptyKill: id => ipc.send('pty:kill', id),
  onData: cb => ipc.on('pty:data', (_e, id, d) => cb(id, d)),
  setBadge: n => ipc.send('badge', n),
  focusWindow: () => ipc.send('win:focus'),
  usage: () => ipc.invoke('usage:get'),
  onCloseTile: cb => ipc.on('tile:close', () => cb()),
  onExit: cb => ipc.on('pty:exit', (_e, id, code) => cb(id, code)),
});
