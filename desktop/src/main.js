import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serialize } from './shared/board.js';
import { openBytes } from './shared/hwp.js';
import { createLibrary } from './shared/library.js';
import { createRelay } from './shared/relay.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const MAX_BOARD_FILE = 50 * 1024 * 1024;
let win = null;
let relay = null;
let quitting = false;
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
  // The last strokes may still be waiting for autosave: let the page store them before the window goes away.
  let flushed = false;
  win.on('close', (e) => {
    if (flushed || win.webContents.isCrashed()) return;
    e.preventDefault();
    const done = async () => {
      if (flushed) return;
      flushed = true;
      clearTimeout(timer);
      await library.idle();
      win?.close();
      if (quitting) app.quit();
    };
    const timer = setTimeout(done, 3000);
    ipcMain.removeHandler('library:flushed');
    ipcMain.handle('library:flushed', () => { done(); });
    win.webContents.send('library:flush');
  });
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

// ---------- board library (autosaved boards in the app's data folder) ----------
const boardsDir = () => path.join(app.getPath('userData'), 'boards');
const library = createLibrary({
  names: async () => { await mkdir(boardsDir(), { recursive: true }); return readdir(boardsDir()); },
  read: (n) => readFile(path.join(boardsDir(), n), 'utf8'),
  // write-then-rename, so a crash or a full disk never leaves a half-written board
  write: async (n, text) => {
    const file = path.join(boardsDir(), n);
    await writeFile(`${file}.tmp`, text, 'utf8');
    for (let i = 0; ; i++) { // Windows: antivirus may hold the old file for a moment
      try { await rename(`${file}.tmp`, file); break; } catch (err) {
        if (i >= 8 || !['EPERM', 'EBUSY', 'EACCES'].includes(err.code)) throw err;
        await new Promise((r) => setTimeout(r, 50 * (i + 1)));
      }
    }
  },
  remove: (n) => rm(path.join(boardsDir(), n), { force: true }),
});
ipcMain.handle('library:list', () => library.list());
ipcMain.handle('library:load', (_e, id) => library.load(id).catch((err) => ({ error: err.message })));
ipcMain.handle('library:save', (_e, id, s) => {
  if (typeof s?.text !== 'string' || typeof s.thumb !== 'string' || !Number.isFinite(s.updatedAt)) throw new Error('bad snapshot');
  return library.save(id, s);
});
ipcMain.handle('library:rename', (_e, id, name) => library.rename(id, name));
ipcMain.handle('library:remove', (_e, id) => library.remove(id));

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
    filters: [
      { name: '보드 · 한글 문서', extensions: ['sketchboard', 'hwp', 'hwpx'] },
      { name: 'SketchBoard', extensions: ['sketchboard'] },
      { name: '한글 문서 (hwp, hwpx)', extensions: ['hwp', 'hwpx'] },
    ],
  });
  if (canceled || !filePaths[0]) return null;
  return readBoardFile(filePaths[0]);
});

ipcMain.handle('board:initial', () => {
  const f = pendingFile; pendingFile = null;
  return f ? readBoardFile(f) : null;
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

/** Reads a .sketchboard, .hwp or .hwpx file. Returns { text, name, … } or { error } (never rejects). */
async function readBoardFile(filePath) {
  try {
    const info = await stat(filePath);
    if (info.size > MAX_BOARD_FILE) return { error: '파일이 너무 커요 (최대 50MB)' };
    const { board, kind, pages, truncated } = openBytes(new Uint8Array(await readFile(filePath)));
    return { text: serialize(board), name: path.basename(filePath).replace(/\.(sketchboard|hwpx?)$/i, ''), kind, pages, truncated };
  } catch (err) {
    return { error: err.code ? '파일을 읽지 못했어요' : err.message };
  }
}

function safeName(name) {
  const n = String(name ?? '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').trim().slice(0, 80);
  return n || '내 보드';
}

// macOS: double-clicking a .sketchboard file.
app.on('open-file', (event, filePath) => {
  event.preventDefault();
  if (win) readBoardFile(filePath).then((f) => win?.webContents.send('board:opened', f));
  else pendingFile = filePath;
});

// One window only; a second launch (e.g. opening another file) focuses it.
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', (_e, argv) => {
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  const f = argv.find((a) => a.toLowerCase().endsWith('.sketchboard'));
  if (f && win) readBoardFile(f).then((b) => win?.webContents.send('board:opened', b));
});

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('before-quit', () => { quitting = true; });
app.on('will-quit', () => { relay?.close(); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
