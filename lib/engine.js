// Moves files or folders to another disk and leaves a link behind.
// Nothing in the game folder changes until the copy has been verified.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const fail = require('./errors');

const KEPT = '.bak'; // same name the guide uses
const PART = '.viceshift-part';
const JOURNAL = 'viceshift-moves.json';

const lstat = (p) => fsp.lstat(p).catch((e) => { if (e.code === 'ENOENT') return null; throw e; });

async function listFiles(root) {
  const st = await fsp.stat(root);
  if (st.isFile()) return [{ rel: '', size: st.size, mtime: st.mtimeMs }];
  const out = [];
  async function walk(rel) {
    for (const e of await fsp.readdir(path.join(root, rel), { withFileTypes: true })) {
      const r = path.join(rel, e.name);
      if (e.isSymbolicLink()) throw fail('nestedLink', { path: path.join(root, r) });
      if (e.isDirectory()) await walk(r);
      else {
        const s = await fsp.stat(path.join(root, r));
        out.push({ rel: r, size: s.size, mtime: s.mtimeMs });
      }
    }
  }
  await walk('');
  return out;
}

async function describe(gameDir, rel) {
  const p = path.join(gameDir, rel);
  const st = await lstat(p);
  if (!st) return { path: rel, state: 'missing', size: 0 };
  if (st.isSymbolicLink()) {
    const target = await fsp.readlink(p);
    const ok = await fsp.stat(p).then(() => true, () => false);
    return { path: rel, state: ok ? 'linked' : 'broken', target, size: 0 };
  }
  const files = await listFiles(p);
  return { path: rel, state: 'real', size: files.reduce((a, f) => a + f.size, 0) };
}

// Accepts the game folder itself or a parent that holds it (the guide's layout uses a "game" subfolder).
async function findGameDir(dir) {
  const has = (d) => fsp.stat(path.join(d, 'data', 'ttdb')).then((s) => s.isDirectory(), () => false);
  if (await has(dir)) return dir;
  for (const e of await fsp.readdir(dir, { withFileTypes: true })) {
    if (e.isDirectory() && await has(path.join(dir, e.name))) return path.join(dir, e.name);
  }
  return null;
}

async function scan(picked, guide) {
  const gameDir = await findGameDir(picked);
  if (!gameDir) return { gameDir: null, picked };
  const gameFiles = await Promise.all(guide.gameFiles.map(async (f) => {
    const st = await fsp.stat(path.join(gameDir, f)).catch(() => null);
    return { path: f, ok: !!st && st.isFile() && st.size > 0 };
  }));
  const options = await Promise.all(guide.options.map(async (o) => {
    const parts = await Promise.all(o.paths.map((p) => describe(gameDir, p)));
    const count = (s) => parts.filter((p) => p.state === s).length;
    return { ...o, parts, size: parts.reduce((a, p) => a + p.size, 0), missing: count('missing'), broken: count('broken'), linked: count('linked'), real: count('real') };
  }));
  const moved = await Promise.all((await readJournal(gameDir)).moves.map(async (m) => {
    const files = await listFiles(m.dest).catch(() => null); // null: the SSD copy cannot be reached
    return { ...m, gone: !files, size: files ? files.reduce((a, f) => a + f.size, 0) : 0, kept: !!(await lstat(path.join(gameDir, m.path) + KEPT)) };
  }));
  return { gameDir, gameFiles, options, moved };
}

// Finds anything that would stop a move, before hours of copying.
async function preflight(gameDir, destRoot, items) {
  for (const item of items) {
    const src = path.join(gameDir, item);
    if (await lstat(src + KEPT)) throw fail('bakExists', { bak: item + KEPT });
    if (await lstat(path.join(destRoot, item))) throw fail('destExists', { path: path.join(destRoot, item) });
    await assertNotInUse(src);
  }
}

async function readJournal(gameDir) {
  try { return JSON.parse(await fsp.readFile(path.join(gameDir, JOURNAL), 'utf8')); }
  catch (e) { if (e.code === 'ENOENT') return { moves: [] }; throw e; }
}

async function writeJournal(gameDir, journal) {
  const p = path.join(gameDir, JOURNAL);
  if (!journal.moves.length) return fsp.rm(p, { force: true });
  await fsp.writeFile(p + '.tmp', JSON.stringify(journal, null, 2));
  await fsp.rename(p + '.tmp', p);
}

async function hashFile(p, signal, onBytes) {
  const h = crypto.createHash('sha256');
  for await (const c of fs.createReadStream(p, { highWaterMark: 4 << 20, signal })) { h.update(c); onBytes(c.length); }
  return h.digest('hex');
}

async function copyFile(from, to, signal, onBytes) {
  await fsp.mkdir(path.dirname(to), { recursive: true });
  const h = crypto.createHash('sha256');
  const out = await fsp.open(to, 'w');
  try {
    for await (const c of fs.createReadStream(from, { highWaterMark: 4 << 20, signal })) {
      h.update(c);
      let off = 0;
      while (off < c.length) off += (await out.write(c, off, c.length - off)).bytesWritten;
      onBytes(c.length);
    }
    await out.sync();
  } finally { await out.close(); }
  const st = await fsp.stat(from);
  await fsp.utimes(to, st.atime, st.mtime);
  return h.digest('hex');
}

// Copies a file or folder, then reads the copy back and compares checksums.
async function copyVerified(from, to, { signal, onProgress, name }) {
  const isDir = (await fsp.stat(from)).isDirectory();
  const files = await listFiles(from);
  const total = files.reduce((a, f) => a + f.size, 0);
  if (isDir) await fsp.mkdir(to, { recursive: true });
  const hashes = [];
  const run = async (phase, fn) => {
    let done = 0;
    const tick = (n) => { done += n; onProgress({ phase, name, done, total }); };
    onProgress({ phase, name, done, total });
    for (let i = 0; i < files.length; i++) await fn(files[i], i, tick);
  };
  await run('copy', async (f, i, tick) => { hashes[i] = await copyFile(path.join(from, f.rel), path.join(to, f.rel), signal, tick); });
  await run('verify', async (f, i, tick) => {
    if (await hashFile(path.join(to, f.rel), signal, tick) !== hashes[i]) {
      throw fail('copyMismatch', { path: path.join(name, f.rel) });
    }
  });
}

async function assertNotInUse(p) {
  if (!(await fsp.stat(p)).isFile()) return;
  try { await (await fsp.open(p, 'r+')).close(); }
  catch (e) { if (e.code === 'EBUSY') throw fail('inUse', { name: path.basename(p) }); }
}

// Symbolic links as in the guide. Folders fall back to a junction, which needs no admin rights.
async function link(target, at, isDir) {
  try { await fsp.symlink(target, at, isDir ? 'dir' : 'file'); }
  catch (e) {
    if (!isDir || e.code !== 'EPERM') throw e;
    await fsp.symlink(target, at, 'junction');
  }
}

async function moveItem({ gameDir, destRoot, item, keepOriginal = true, signal, onProgress = () => {} }) {
  const src = path.join(gameDir, item);
  const dest = path.join(destRoot, item);
  const kept = src + KEPT;
  const part = dest + PART;
  const st = await lstat(src);
  if (!st) throw await lstat(kept) ? fail('renameBak', { name: item, bak: item + KEPT }) : fail('notFound', { name: item });
  if (st.isSymbolicLink()) return { skipped: true };
  if (await lstat(kept)) throw fail('bakExists', { bak: item + KEPT });
  if (await lstat(dest)) throw fail('destExists', { path: dest });
  await assertNotInUse(src);

  try {
    await fsp.rm(part, { recursive: true, force: true });
    await copyVerified(src, part, { signal, onProgress, name: item });
    signal?.throwIfAborted();
    await fsp.rename(part, dest);
  } catch (e) {
    await fsp.rm(part, { recursive: true, force: true }).catch(() => {});
    throw e;
  }

  onProgress({ phase: 'link', name: item, done: 1, total: 1 });
  let renamed = false;
  try {
    await fsp.rename(src, kept);
    renamed = true;
    await link(dest, src, st.isDirectory());
    await fsp.access(src, fs.constants.R_OK);
    const journal = await readJournal(gameDir);
    journal.moves = journal.moves.filter((m) => m.path !== item).concat({ path: item, dest, movedAt: new Date().toISOString() });
    await writeJournal(gameDir, journal);
  } catch (e) {
    if (renamed) {
      if ((await lstat(src))?.isSymbolicLink()) await fsp.unlink(src);
      await fsp.rename(kept, src);
    }
    await fsp.rm(dest, { recursive: true, force: true }).catch(() => {});
    throw e;
  }
  let warning;
  if (!keepOriginal) {
    await fsp.rm(kept, { recursive: true, force: true }).catch((e) => { warning = { key: 'deleteFailed', params: { path: kept, msg: e.message } }; });
  }
  return { dest, warning };
}

const sameTree = (a, b) => {
  const key = (l) => l.map((f) => `${f.rel}|${f.size}|${Math.round(f.mtime / 2000)}`).sort().join('\n');
  return key(a) === key(b);
};

async function restoreItem({ gameDir, item, signal, onProgress = () => {} }) {
  const journal = await readJournal(gameDir);
  const move = journal.moves.find((m) => m.path === item);
  if (!move) throw fail('noRecord', { name: item });
  const src = path.join(gameDir, item);
  const kept = src + KEPT;
  const part = src + PART;
  const st = await lstat(src);
  if (!st?.isSymbolicLink()) throw fail('notLink', { name: item });
  const [real, expected] = await Promise.all([fsp.realpath(src), fsp.realpath(move.dest)]);
  if (real.toLowerCase() !== expected.toLowerCase()) throw fail('wrongLink', { name: item, path: real });

  const hasKept = !!(await lstat(kept));
  // The kept original is only reused if the SSD copy has not changed since.
  const reuse = hasKept && sameTree(await listFiles(kept), await listFiles(move.dest));
  if (!reuse) {
    try {
      await fsp.rm(part, { recursive: true, force: true });
      await copyVerified(move.dest, part, { signal, onProgress, name: item });
      signal?.throwIfAborted();
    } catch (e) {
      await fsp.rm(part, { recursive: true, force: true }).catch(() => {});
      throw e;
    }
  }
  onProgress({ phase: 'link', name: item, done: 1, total: 1 });
  await fsp.unlink(src);
  try { await fsp.rename(reuse ? kept : part, src); }
  catch (e) {
    await link(move.dest, src, (await fsp.stat(move.dest)).isDirectory());
    throw e;
  }
  journal.moves = journal.moves.filter((m) => m !== move);
  await writeJournal(gameDir, journal);
  if (hasKept && !reuse) await fsp.rm(kept, { recursive: true, force: true });
  await fsp.rm(move.dest, { recursive: true, force: true });
  return { restored: true };
}

// Bytes an undo has to copy back for each of these moves (0 when the original was kept).
async function restoreSizes(gameDir, moves) {
  const sizes = {};
  for (const m of moves) {
    const kept = await lstat(path.join(gameDir, m.path) + KEPT);
    sizes[m.path] = kept ? 0 : (await listFiles(m.dest)).reduce((a, f) => a + f.size, 0);
  }
  return sizes;
}

// File links need admin rights or Windows Developer Mode.
async function canSymlink() {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'viceshift-'));
  try {
    await fsp.writeFile(path.join(dir, 'a'), '');
    await fsp.symlink(path.join(dir, 'a'), path.join(dir, 'b'), 'file');
    return true;
  } catch { return false; }
  finally { await fsp.rm(dir, { recursive: true, force: true }); }
}

module.exports = { scan, findGameDir, preflight, moveItem, restoreItem, restoreSizes, canSymlink, readJournal, KEPT, JOURNAL };
