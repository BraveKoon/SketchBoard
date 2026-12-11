import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { readFile, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRelay } from './shared/relay.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const MAX_BOARD_FILE = 50 * 1024 * 1024;
let win = null;
let relay = null;
let pendingFile = process.argv.find((a) => a.toLowerCase().endsWith('.sketchboard')) ?? null;

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 760,
    minHeight: 520,
    backgroundColor: '#F4F1EA',
    title: 'SketchBoard',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(here, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.loadFile(path.join(here, 'renderer', 'index.html'));
  win.on('closed', () => { win = null; });
}

/** Addresses other people on the same Wi-Fi/LAN can use to reach this computer. */
function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list ?? []) if (i.family === 'IPv4' && !i.internal) out.push(i.address);
  }
  return out;
}

ipcMain.handle('relay:start', async () => {
  if (!relay) relay = await createRelay({ host: '0.0.0.0', port: 0 });
  return { port: relay.port, addresses: lanAddresses() };
});
ipcMain.handle('relay:stop', async () => {
  const r = relay; relay = null;
  if (r) await r.close();
});

ipcMain.handle('board:save', async (_e, { text, name }) => {
  if (typeof text !== 'string' || text.length > MAX_BOARD_FILE) return { saved: false };
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: '보드 저장',
    defaultPath: path.join(app.getPath('documents'), `${safeName(name)}.sketchboard`),
    filters: [{ name: 'SketchBoard', extensions: ['sketchboard'] }],
  });
  if (canceled || !filePath) return { saved: false };
  await writeFile(filePath, text, 'utf8');
  return { saved: true, path: filePath };
});

ipcMain.handle('board:open', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: '보드 열기',
    properties: ['openFile'],
    filters: [{ name: 'SketchBoard', extensions: ['sketchboard'] }],
  });
  if (canceled || !filePaths[0]) return null;
  return readBoardFile(filePaths[0]);
});

ipcMain.handle('board:initial', () => {
  const f = pendingFile; pendingFile = null;
  return f ? readBoardFile(f).catch(() => null) : null;
});

ipcMain.handle('export:save', async (_e, { name, ext, data }) => {
  if (ext !== 'png' && ext !== 'svg') return { saved: false };
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: '내보내기',
    defaultPath: path.join(app.getPath('pictures'), `${safeName(name)}.${ext}`),
    filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
  });
  if (canceled || !filePath) return { saved: false };
  await writeFile(filePath, typeof data === 'string' ? data : Buffer.from(data));
  return { saved: true, path: filePath };
});

ipcMain.handle('file:reveal', (_e, filePath) => { if (typeof filePath === 'string') shell.showItemInFolder(filePath); });

async function readBoardFile(filePath) {
  const info = await stat(filePath);
  if (info.size > MAX_BOARD_FILE) throw new Error('파일이 너무 커요');
  return { text: await readFile(filePath, 'utf8'), name: path.basename(filePath).replace(/\.sketchboard$/i, '') };
}

function safeName(name) {
  const n = String(name ?? '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').trim().slice(0, 80);
  return n || '내 보드';
}

// macOS: double-clicking a .sketchboard file.
app.on('open-file', (event, filePath) => {
  event.preventDefault();
  if (win) readBoardFile(filePath).then((f) => win?.webContents.send('board:opened', f)).catch(() => {});
  else pendingFile = filePath;
});

// One window only; a second launch (e.g. opening another file) focuses it.
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', (_e, argv) => {
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  const f = argv.find((a) => a.toLowerCase().endsWith('.sketchboard'));
  if (f && win) readBoardFile(f).then((b) => win?.webContents.send('board:opened', b)).catch(() => {});
});

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('before-quit', () => { relay?.close(); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
