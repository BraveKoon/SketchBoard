const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('sketchboard', {
  startRelay: () => ipcRenderer.invoke('relay:start'),
  stopRelay: () => ipcRenderer.invoke('relay:stop'),
  saveBoard: (payload) => ipcRenderer.invoke('board:save', payload),
  openBoard: () => ipcRenderer.invoke('board:open'),
  initialBoard: () => ipcRenderer.invoke('board:initial'),
  library: {
    list: () => ipcRenderer.invoke('library:list'),
    load: (id) => ipcRenderer.invoke('library:load', id),
    save: (id, snapshot) => ipcRenderer.invoke('library:save', id, snapshot),
    rename: (id, name) => ipcRenderer.invoke('library:rename', id, name),
    remove: (id) => ipcRenderer.invoke('library:remove', id),
    onFlush: (cb) => ipcRenderer.on('library:flush', async () => { try { await cb(); } finally { ipcRenderer.invoke('library:flushed'); } }),
  },
  exportFile: (payload) => ipcRenderer.invoke('export:save', payload),
  revealFile: (p) => ipcRenderer.invoke('file:reveal', p),
  onBoardOpened: (cb) => ipcRenderer.on('board:opened', (_e, f) => cb(f)),
});
