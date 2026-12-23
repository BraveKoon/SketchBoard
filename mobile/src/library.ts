import { Directory, File, Paths } from 'expo-file-system';
import { createLibrary } from './shared/library';

const dir = () => { const d = new Directory(Paths.document, 'boards'); if (!d.exists) d.create({ intermediates: true, idempotent: true }); return d; };

/** Every board on this device, one file each in Documents/boards. */
export const library = createLibrary({
  names: async () => {
    const files = dir().list().filter((f): f is File => f instanceof File);
    const names = new Set(files.map((f) => f.name));
    for (const f of files) {
      if (!f.name.endsWith('.tmp')) continue;
      const target = f.name.slice(0, -4);
      names.delete(f.name);
      // iOS replaces a file by delete + move; if the app was killed in between, the .tmp is the only copy.
      if (names.has(target)) f.delete(); else { await f.move(new File(dir(), target)); names.add(target); }
    }
    return [...names];
  },
  read: async (n) => new File(dir(), n).text(),
  // Write a temporary copy first: an interrupted save never leaves a half-written board.
  write: async (n, text) => {
    const tmp = new File(dir(), `${n}.tmp`);
    tmp.create({ overwrite: true });
    await tmp.write(text); // must finish before the move replaces the real file
    await tmp.move(new File(dir(), n), { overwrite: true });
  },
  remove: async (n) => { const f = new File(dir(), n); if (f.exists) f.delete(); },
});
