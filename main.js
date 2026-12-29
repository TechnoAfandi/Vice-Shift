const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const guide = require('./guide.json');
const engine = require('./lib/engine');
const win32 = require('./lib/windows');
const { evaluate } = require('./lib/checks');
const fail = require('./lib/errors');
const locales = require('./renderer/locales');

const LINKS = {
  guide: guide.guide.url,
  author: `https://www.reddit.com/user/${guide.guide.author}/`,
  gui: 'https://technoafandi.com/',
};
let win;
let job = null;
let lang = 'en';
const say = (key) => locales.plain(lang, key);

const file = (n) => path.join(app.getPath('userData'), n);
const readJson = (p) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };
const writeJson = (p, v) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(v, null, 2)); };

// Errors go back as data so the window can show the message without Electron's prefix.
const handle = (name, fn) => ipcMain.handle(name, async (_e, arg) => {
  try { return { ok: true, value: await fn(arg) }; }
  catch (e) { return { ok: false, error: e.message, key: e.key, params: e.params, stopped: e.name === 'AbortError' }; }
});

async function plan({ gameDir, destRoot, options }) {
  const [sys, scan] = await Promise.all([win32.systemInfo(), engine.scan(gameDir, guide)]);
  if (!scan.gameDir) throw fail('gameGone');
  const chosen = scan.options.filter((o) => options.includes(o.id));
  const parts = chosen.flatMap((o) => o.parts).filter((p) => p.state === 'real');
  const moveBytes = parts.reduce((a, p) => a + p.size, 0);
  const includesCore = chosen.some((o) => o.required && o.real);
  const verdict = evaluate({ guide, sys, gameDir: scan.gameDir, destRoot, moveBytes, includesCore });
  const needsFileLinks = chosen.some((o) => o.real && o.paths.some((p) => p.endsWith('.rpf')));
  if (needsFileLinks && !(await engine.canSymlink())) verdict.needsAdmin = true;
  return { ...verdict, gameDir: scan.gameDir, admin: sys.admin, items: parts.map((p) => ({ path: p.path, size: p.size })), canUndoPaging: fs.existsSync(file('paging-backup.json')) };
}

async function runJob(fn) {
  if (job) throw fail('busy');
  job = new AbortController();
  let last = 0;
  const send = (p) => {
    const now = Date.now();
    if (p.phase !== 'link' && p.done !== p.total && now - last < 100) return;
    last = now;
    if (!win.isDestroyed()) win.webContents.send('progress', p);
  };
  try { return await fn(job.signal, send); }
  finally { job = null; }
}

handle('boot', async () => {
  const saved = readJson(file('state.json'));
  lang = saved?.lang || (app.getLocale().startsWith('ar') ? 'ar' : 'en');
  return { guide, saved, lang };
});
handle('save', (s) => { lang = s.lang; writeJson(file('state.json'), s); });
handle('pickGame', async () => {
  const r = await dialog.showOpenDialog(win, { title: say('dlgGame'), properties: ['openDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});
handle('pickDest', async () => {
  const r = await dialog.showOpenDialog(win, { title: say('dlgDest'), properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled) return null;
  const p = r.filePaths[0];
  return path.basename(p) === guide.folderName ? p : path.join(p, guide.folderName);
});
handle('scan', (dir) => engine.scan(dir, guide));
handle('volumes', async () => (await win32.systemInfo()).volumes);
handle('check', plan);

handle('setPagefile', async (drives) => {
  const sys = await win32.systemInfo();
  if (!sys.admin) throw fail('adminMemory');
  const minMB = guide.minPagefileGB * 1024;
  for (const d of drives) {
    const v = sys.volumes.find((x) => x.letter === d);
    if (!v) throw fail('driveMissing', { d: `${d}:` });
    const now = sys.usage.find((u) => win32.letterOf(u.name) === d)?.mb || 0;
    if (v.free < (minMB - now + 1024) * 1024 ** 2) throw fail('noRoomPaging', { d: `${d}:`, gb: guide.minPagefileGB });
  }
  if (!fs.existsSync(file('paging-backup.json'))) writeJson(file('paging-backup.json'), sys.paging);
  await win32.writePaging(win32.planPaging(sys.paging, drives, minMB, sys.systemDrive));
});
handle('undoPagefile', async () => {
  const saved = readJson(file('paging-backup.json'));
  if (!saved) throw fail('noBackup');
  await win32.writePaging(saved);
  fs.rmSync(file('paging-backup.json'));
});

handle('relaunchAdmin', async () => {
  const exe = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
  const q = (s) => `'${s.replace(/'/g, "''")}'`;
  const args = app.isPackaged ? '' : ` -ArgumentList ${q(`"${app.getAppPath()}"`)}`;
  try { await win32.ps(`Start-Process -FilePath ${q(exe)}${args} -Verb RunAs`); }
  catch { throw fail('uacDenied'); }
  app.quit();
});

handle('start', (req) => runJob(async (signal, send) => {
  const p = await plan(req);
  if (!p.ready) throw fail(p.problems[0].key, p.problems[0].params);
  if (p.needsAdmin) throw fail('needAdmin');
  await engine.preflight(p.gameDir, req.destRoot, p.items.map((i) => i.path));
  const total = p.items.reduce((a, i) => a + i.size, 0);
  const warnings = [];
  let before = 0;
  let n = 0;
  for (const i of p.items) {
    n++;
    const r = await engine.moveItem({
      gameDir: p.gameDir, destRoot: req.destRoot, item: i.path, keepOriginal: req.keepOriginal, signal,
      onProgress: (x) => send({ ...x, rest: total - before / 2 - i.size, index: n, count: p.items.length, overall: (before + (x.phase === 'copy' ? x.done : x.phase === 'verify' ? x.total + x.done : 2 * i.size)) / (2 * total || 1) }),
    });
    if (r.warning) warnings.push(r.warning);
    before += 2 * i.size;
  }
  return { count: p.items.length, bytes: total, warnings };
}));

// Moves back the given paths, or everything when no paths are given.
handle('restore', ({ gameDir, paths }) => runJob(async (signal, send) => {
  const moves = (await engine.readJournal(gameDir)).moves.filter((m) => !paths || paths.includes(m.path));
  const [sys, sizes] = await Promise.all([win32.systemInfo(), engine.restoreSizes(gameDir, moves)]);
  const need = Object.values(sizes).reduce((a, b) => a + b, 0);
  const vol = sys.volumes.find((v) => v.letter === win32.letterOf(gameDir));
  if (vol && vol.free < need) throw fail('restoreSpace', { d: `${vol.letter}:`, gb: Math.ceil(need / 1024 ** 3) });
  let n = 0;
  let rest = need;
  for (const m of moves) {
    n++;
    rest -= sizes[m.path];
    await engine.restoreItem({ gameDir, item: m.path, signal, onProgress: (x) => send({ ...x, undo: true, rest, index: n, count: moves.length, overall: (n - 1 + (x.total ? x.done / x.total : 1) / (x.phase === 'copy' ? 2 : 1)) / moves.length }) });
  }
  return { count: moves.length };
}));
handle('cancel', () => { job?.abort(); });
handle('open', (key) => { if (LINKS[key]) return shell.openExternal(LINKS[key]); });

app.whenReady().then(() => {
  win = new BrowserWindow({
    width: 1120, height: 760, minWidth: 900, minHeight: 640, backgroundColor: '#1b0b2e', autoHideMenuBar: true, title: 'Vice Shift', icon: path.join(__dirname, 'renderer', 'icon.ico'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), zoomFactor: 0.88 }, // overall interface size
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('close', (e) => {
    if (!job) return;
    e.preventDefault();
    const stop = dialog.showMessageBoxSync(win, { type: 'warning', buttons: [say('closeKeep'), say('closeStop')], defaultId: 0, cancelId: 0, message: say('closeMsg'), detail: say('closeDetail') });
    if (stop !== 1) return;
    job?.abort();
    const t = setInterval(() => { if (!job) { clearInterval(t); win.close(); } }, 100);
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
});
app.on('window-all-closed', () => app.quit());
