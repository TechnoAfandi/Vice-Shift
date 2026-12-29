const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const guide = require('../guide.json');
const engine = require('../lib/engine');
const w = require('../lib/windows');
const { evaluate, GB } = require('../lib/checks');

function sandbox(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vs-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const gameDir = path.join(root, 'Grand Theft Auto VI', 'game');
  const put = (p, s) => { const f = path.join(gameDir, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
  for (const p of guide.options[0].paths) put(`${p}/sub/a.ttpf`, p.repeat(2000));
  for (const p of guide.gameFiles) put(p, p.repeat(5000));
  return { root, gameDir, destRoot: path.join(root, 'ssd', 'GTA6_SSD') };
}
const terrain = 'data/ttdb/terrain';
const content = (g) => fs.readFileSync(path.join(g, terrain, 'sub', 'a.ttpf'), 'utf8');
const isLink = (p) => fs.lstatSync(p).isSymbolicLink();

test('finds the game in a parent folder and reports sizes', async (t) => {
  const s = sandbox(t);
  const r = await engine.scan(path.dirname(s.gameDir), guide);
  assert.equal(r.gameDir, s.gameDir);
  assert.equal(r.options[0].real, 11);
  assert.ok(r.options[0].size > 0);
  assert.equal(r.options.find((o) => o.id === 'minigames').missing, 2);
  assert.equal((await engine.scan(os.tmpdir(), { ...guide }).catch(() => ({ gameDir: null }))).gameDir, null);
});

for (const keepOriginal of [true, false]) {
  test(`folder round trip, keepOriginal=${keepOriginal}`, async (t) => {
    const s = sandbox(t);
    const src = path.join(s.gameDir, terrain);
    const before = content(s.gameDir);
    await engine.moveItem({ ...s, item: terrain, keepOriginal });
    assert.ok(isLink(src));
    assert.equal(content(s.gameDir), before);
    assert.equal(fs.existsSync(src + '.bak'), keepOriginal);
    assert.equal((await engine.restoreSizes(s.gameDir, (await engine.readJournal(s.gameDir)).moves))[terrain] === 0, keepOriginal);
    await engine.restoreItem({ gameDir: s.gameDir, item: terrain });
    assert.ok(!isLink(src));
    assert.equal(content(s.gameDir), before);
    assert.ok(!fs.existsSync(src + '.bak'));
    assert.ok(!fs.existsSync(path.join(s.destRoot, terrain)));
    assert.ok(!fs.existsSync(path.join(s.gameDir, engine.JOURNAL)));
  });
}

test('moving one item back leaves the others on the SSD', async (t) => {
  const s = sandbox(t);
  const maps = 'data/ttdb/maps';
  await engine.moveItem({ ...s, item: terrain });
  await engine.moveItem({ ...s, item: maps, keepOriginal: false });
  let { moved } = await engine.scan(s.gameDir, guide);
  assert.deepEqual(moved.map((m) => [m.path, m.kept, m.gone]), [[terrain, true, false], [maps, false, false]]);
  await engine.restoreItem({ gameDir: s.gameDir, item: terrain });
  assert.ok(!isLink(path.join(s.gameDir, terrain)));
  assert.ok(isLink(path.join(s.gameDir, maps)));
  assert.ok(fs.existsSync(path.join(s.destRoot, maps, 'sub', 'a.ttpf')));
  fs.rmSync(path.join(s.destRoot, maps), { recursive: true });
  ({ moved } = await engine.scan(s.gameDir, guide));
  assert.deepEqual(moved.map((m) => [m.path, m.gone]), [[maps, true]]);
});

test('undo keeps changes made on the SSD after the move', async (t) => {
  const s = sandbox(t);
  await engine.moveItem({ ...s, item: terrain });
  fs.writeFileSync(path.join(s.gameDir, terrain, 'new.txt'), 'new');
  await engine.restoreItem({ gameDir: s.gameDir, item: terrain });
  assert.equal(fs.readFileSync(path.join(s.gameDir, terrain, 'new.txt'), 'utf8'), 'new');
});

test('file round trip, or clean rollback without link rights', async (t) => {
  const s = sandbox(t);
  const src = path.join(s.gameDir, 'packs.rpf');
  const before = fs.readFileSync(src, 'utf8');
  if (await engine.canSymlink()) {
    await engine.moveItem({ ...s, item: 'packs.rpf', keepOriginal: false });
    assert.ok(isLink(src));
    await engine.restoreItem({ gameDir: s.gameDir, item: 'packs.rpf' });
  } else {
    t.diagnostic('no rights to create file links: testing rollback');
    await assert.rejects(engine.moveItem({ ...s, item: 'packs.rpf' }));
    assert.ok(!fs.existsSync(path.join(s.destRoot, 'packs.rpf')));
  }
  assert.ok(!isLink(src));
  assert.equal(fs.readFileSync(src, 'utf8'), before);
});

test('failed linking puts the original back', async (t) => {
  const s = sandbox(t);
  t.mock.method(fs.promises, 'symlink', async () => { throw new Error('link failed'); });
  await assert.rejects(engine.moveItem({ ...s, item: terrain }), /link failed/);
  assert.ok(!isLink(path.join(s.gameDir, terrain)));
  assert.ok(content(s.gameDir));
  assert.ok(!fs.existsSync(path.join(s.destRoot, terrain)));
});

test('stopping during the copy changes nothing', async (t) => {
  const s = sandbox(t);
  const ac = new AbortController();
  await assert.rejects(engine.moveItem({ ...s, item: terrain, signal: ac.signal, onProgress: () => ac.abort() }), { name: 'AbortError' });
  assert.ok(!isLink(path.join(s.gameDir, terrain)));
  assert.deepEqual(fs.readdirSync(path.join(s.destRoot, 'data', 'ttdb')), []);
});

test('never overwrites existing files', async (t) => {
  const s = sandbox(t);
  const there = path.join(s.destRoot, terrain);
  fs.mkdirSync(there, { recursive: true });
  fs.writeFileSync(path.join(there, 'mine.txt'), 'x');
  await assert.rejects(engine.preflight(s.gameDir, s.destRoot, [terrain]), /already exists/);
  await assert.rejects(engine.moveItem({ ...s, item: terrain }), /already exists/);
  assert.ok(fs.existsSync(path.join(there, 'mine.txt')));
});

test('Arabic and English have the same texts and placeholders', () => {
  const { all, html } = require('../renderer/locales');
  const holes = (s) => [...new Set(s.match(/\{\w+\}/g) || [])].sort();
  assert.deepEqual(Object.keys(all.ar).sort(), Object.keys(all.en).sort());
  for (const k of Object.keys(all.en)) assert.deepEqual(holes(all.ar[k]), holes(all.en[k]), k);
  for (const o of guide.options) assert.ok(all.en[`opt_${o.id}`] && all.en[`opt_${o.id}_about`]);
  assert.ok(!html('en', 'sysError', { msg: '<img>' }).includes('<img>'));
});

test('time left follows the measured speed', () => {
  const eta = require('../renderer/eta');
  const hdd = { media: 'HDD' };
  const nvme = { media: 'SSD', bus: 'NVMe' };
  const MB = 1024 ** 2;
  assert.ok(eta.guess(hdd, nvme, 57 * GB) > eta.guess(nvme, nvme, 57 * GB));
  const left = eta.tracker(eta.guessRates(hdd, nvme));
  const total = 1000 * MB;
  let ms;
  // 100 MB/s copy, then 500 MB/s check, with one equal item still to come.
  for (let s = 0; s <= 10; s++) ms = left({ phase: 'copy', name: 'a', done: s * 100 * MB, total, rest: total }, s * 1000);
  for (let s = 0; s <= 2; s++) ms = left({ phase: 'verify', name: 'a', done: s * 500 * MB, total, rest: total }, 10000 + s * 1000);
  assert.ok(ms > 10500 && ms < 13500, `${ms}`); // 10 s to copy, 1 to 2 s to check
  assert.equal(left({ phase: 'link', name: 'b', done: 1, total: 1, rest: 0 }, 30000), 0);
});

test('page file planning', () => {
  assert.deepEqual(w.planPaging(['?:\\pagefile.sys'], ['D'], 16384, 'C'), ['C:\\pagefile.sys 0 0', 'D:\\pagefile.sys 16384 32768']);
  assert.deepEqual(w.planPaging(['c:\\pagefile.sys 32768 65536'], ['C', 'J'], 16384, 'C'), ['c:\\pagefile.sys 32768 65536', 'J:\\pagefile.sys 16384 32768']);
  assert.deepEqual(w.planPaging([], ['D', 'D'], 16384, 'C'), ['D:\\pagefile.sys 16384 32768']);
});

test('page file status', () => {
  const s = (paging, usage, d) => w.pagefileStatus({ paging, usage }, d, 16384);
  assert.equal(s(['?:\\pagefile.sys'], [{ name: 'C:\\pagefile.sys', mb: 8192 }], 'C').ok, false);
  assert.equal(s(['?:\\pagefile.sys'], [{ name: 'C:\\pagefile.sys', mb: 8192 }], 'D').mode, 'none');
  const p = s(['D:\\pagefile.sys 16384 32768'], [], 'D');
  assert.ok(p.ok && p.pendingRestart);
});

test('disk verdicts', () => {
  const vol = (letter, disk, media, free, fsName = 'NTFS') => ({ letter, disk, media, free: free * GB, size: 1000 * GB, fs: fsName });
  const run = (dest, moveGB, paging = []) => evaluate({ guide, gameDir: 'E:\\g', destRoot: 'C:\\GTA6_SSD', moveBytes: moveGB * GB, includesCore: true,
    sys: { volumes: [vol('E', 0, 'HDD', 100), dest], paging, usage: [] } });
  assert.ok(run(vol('C', 1, 'SSD', 80), 57).ready);
  assert.ok(!run(vol('C', 1, 'SSD', 79), 57).ready);
  assert.ok(!run(vol('C', 1, 'SSD', 140), 128).ready);
  assert.ok(!run(vol('C', 1, 'SSD', 90), 57, ['C:\\pagefile.sys 16384 32768']).ready);
  assert.ok(!run(vol('C', 1, 'SSD', 500, 'exFAT'), 57).ready);
  assert.equal(run(vol('C', 0, 'HDD', 500), 57).warnings.length, 2);
});

test('reads this PC and writes a multi-line registry value', { skip: process.platform !== 'win32' }, async () => {
  const key = `HKCU:\\Software\\ViceShiftTest-${process.pid}`;
  const [info] = await Promise.all([w.systemInfo(), (async () => {
    await w.ps(`New-Item -Path '${key}' | Out-Null`);
    try {
      for (const lines of [['C:\\pagefile.sys 0 0', 'D:\\pagefile.sys 16384 32768'], ['?:\\pagefile.sys']]) {
        await w.writePaging(lines, key);
        const out = JSON.parse(await w.ps(`$k=Get-Item '${key}'; [pscustomobject]@{kind="$($k.GetValueKind('PagingFiles'))";v=@($k.GetValue('PagingFiles'))} | ConvertTo-Json -Compress`));
        assert.deepEqual(out, { kind: 'MultiString', v: lines });
      }
    } finally { await w.ps(`Remove-Item -Path '${key}'`); }
  })()]);
  assert.ok(info.volumes.length && Array.isArray(info.usage) && Array.isArray(info.paging));
});
