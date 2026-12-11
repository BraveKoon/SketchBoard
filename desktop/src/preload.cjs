const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('sketchboard', {
  startRelay: () => ipcRenderer.invoke('relay:start'),
  stopRelay: () => ipcRenderer.invoke('relay:stop'),
  saveBoard: (payload) => ipcRenderer.invoke('board:save', payload),
  openBoard: () => ipcRenderer.invoke('board:open'),
  initialBoard: () => ipcRenderer.invoke('board:initial'),
  exportFile: (payload) => ipcRenderer.invoke('export:save', payload),
  revealFile: (p) => ipcRenderer.invoke('file:reveal', p),
  onBoardOpened: (cb) => ipcRenderer.on('board:opened', (_e, f) => cb(f)),
});
