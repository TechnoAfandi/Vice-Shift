const GB = 1024 ** 3;
const view = document.getElementById('view');
const rail = document.getElementById('rail');
const root = document.documentElement;
const { esc } = locales;
const S = { step: 0, reached: 0, gameDir: null, destRoot: null, options: ['ttdb'], keep: true, lang: 'en', motion: true, scan: null, check: null, running: false };
let guide;
let volumes = null;
let redraw = () => {}; // draws the current screen again, for example after a language change
let visit = 0; // goes up on every navigation, so a slow check cannot draw over a newer screen

const t = (key, params) => locales.html(S.lang, key, params);
const size = (b) => b >= GB ? `${(b / GB).toFixed(b >= 100 * GB ? 0 : 1)} GB` : `${Math.max(b ? 1 : 0, Math.round(b / 1024 ** 2))} MB`;
const note = (kind, html) => `<div class="note ${kind}">${html}</div>`;
const notes = (kind, list) => list.map((m) => note(kind, t(m.key, m.params))).join('');
const btn = (id, key, cls = '', off = false) => `<button class="btn ${cls}" id="${id}" ${off ? 'disabled' : ''}>${t(key)}</button>`;
function duration(ms) {
  const m = Math.ceil(ms / 60000);
  const word = (key, p) => locales.plain(S.lang, key, p);
  return m <= 1 ? word('underMin') : m < 60 ? word('mins', { m }) : word('hours', { h: Math.floor(m / 60), m: m % 60 });
}
const timeText = (key, ms) => t(key, { time: '\u0000' }).replace(/<bdi[^>]*>\u0000<\/bdi>/, `<bdi>${duration(ms)}</bdi>`);
const message = (e) => e.key ? t(e.key, e.params) : t('sysError', { msg: e.message });

async function call(name, arg) {
  const r = await api[name](arg);
  if (!r.ok) throw Object.assign(new Error(r.error), { stopped: r.stopped, key: r.key, params: r.params });
  return r.value;
}
const save = () => call('save', { gameDir: S.gameDir, destRoot: S.destRoot, options: S.options, keep: S.keep, step: S.step, lang: S.lang, motion: S.motion });

rail.innerHTML = [0, 1, 2, 3, 4].map((i) => `<li><button data-step="${i}"></button></li>`).join('');
function chrome() {
  root.lang = S.lang;
  root.dir = S.lang === 'ar' ? 'rtl' : 'ltr';
  root.classList.toggle('calm', !S.motion);
  document.querySelectorAll('[data-t]').forEach((el) => { el.innerHTML = t(el.dataset.t); });
  const lang = document.getElementById('lang');
  lang.textContent = S.lang === 'ar' ? 'English' : 'العربية';
  lang.lang = S.lang === 'ar' ? 'en' : 'ar';
  lang.disabled = S.running;
  document.getElementById('motion').innerHTML = t(S.motion ? 'motionOn' : 'motionOff');
  rail.querySelectorAll('button').forEach((b, i) => {
    b.innerHTML = t(`step${i}`);
    b.disabled = i > S.reached || S.running;
    b.toggleAttribute('aria-current', i === S.step);
  });
  const now = rail.children[S.step].firstChild;
  const pill = document.getElementById('pill');
  pill.style.height = `${now.offsetHeight}px`;
  pill.style.transform = `translateY(${now.parentElement.offsetTop}px)`;
}

// The bar above the footer that holds the button for the next step.
const dock = document.getElementById('dock');
const nextBtn = (id, key, hint, ready = true) => ({ id, key, hint, ready });
const ARROW = '<svg class="arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15M13 5l7 7-7 7"/></svg>';
function setDock(d) {
  const was = dock.dataset.key;
  dock.dataset.key = d ? `${S.step}${d.id}${d.ready}` : '';
  dock.className = d ? (d.ready ? 'ready' : 'waiting') : '';
  dock.innerHTML = d ? `<span><b>${t(d.ready ? 'stepDone' : 'stepWait', { i: S.step + 1 })}</b><span class="small">${d.hint}</span></span>
    <button class="btn go next" id="${d.id}" ${d.ready ? '' : 'disabled'}>${t(d.key)}${ARROW}</button>` : '';
  if (d?.ready && was !== dock.dataset.key) dock.classList.add('pop');
}

function paint(html, handlers = {}, still = false, next = null) {
  view.classList.toggle('still', still);
  view.innerHTML = html;
  setDock(next);
  if (!still) view.scrollTop = 0;
  for (const [id, fn] of Object.entries(handlers)) {
    const el = document.getElementById(id);
    if (el) el.onclick = async () => { el.disabled = true; try { await fn(); } catch (e) { fail(e); } finally { el.disabled = false; } };
  }
  chrome();
}
function fail(e) {
  view.querySelector('.note.err')?.remove();
  const row = view.querySelector(':scope>.row:last-of-type');
  const html = note('bad err', message(e));
  if (row) row.insertAdjacentHTML('beforebegin', html); else view.insertAdjacentHTML('beforeend', html);
  view.querySelector('.note.err').scrollIntoView({ block: 'center' });
}
function show(draw) { redraw = draw; draw(); }
function go(step) {
  visit++;
  const forward = step >= S.step ? 1 : -1;
  view.style.setProperty('--from', `${forward * (S.lang === 'ar' ? -1 : 1) * 60}px`);
  S.step = step;
  S.reached = Math.max(S.reached, step);
  save();
  return [game, files, ssd, memory, move][step]();
}
// Shows a waiting screen while work runs. Returns null if the user has moved on meanwhile.
async function waiting(key, work) {
  const mine = visit;
  show(() => paint(`<h2>${t(key)}</h2><p class="lead">${t('waitLead')}</p><div class="wait" aria-hidden="true"><div class="platter"></div><span></span><span></span><span></span></div>`));
  const value = await work();
  return mine === visit ? value : null;
}

rail.onclick = (e) => { const b = e.target.closest('[data-step]'); if (b && !b.disabled) Promise.resolve(go(+b.dataset.step)).catch(fail); };
document.querySelector('footer').onclick = (e) => { const k = e.target.dataset.open; if (k) call('open', k); };
document.getElementById('lang').onclick = () => { S.lang = S.lang === 'ar' ? 'en' : 'ar'; save(); redraw(); };
document.getElementById('motion').onclick = () => { S.motion = !S.motion; save(); chrome(); };

const chosen = () => S.scan.options.filter((o) => S.options.includes(o.id));
const toMove = () => chosen().reduce((a, o) => a + o.size, 0);

async function rescan(dir) {
  const scan = await call('scan', dir);
  if (!scan.gameDir) { S.scan = null; throw Object.assign(new Error('no game'), { key: 'noGame', params: { path: dir } }); }
  S.scan = scan;
  S.gameDir = scan.gameDir;
}

// Options that have files on the SSD, with the moves that belong to each.
const onSsd = () => S.scan.options.map((o) => ({ ...o, moves: S.scan.moved.filter((m) => o.paths.includes(m.path)) })).filter((o) => o.moves.length);
const optName = (id) => locales.plain(S.lang, `opt_${id}`);
function movedList() {
  const row = (o) => {
    const copy = o.moves.reduce((a, m) => a + (m.kept ? 0 : m.size), 0);
    const gone = o.moves.some((m) => m.gone);
    return `<div class="opt back"><span><b>${t(`opt_${o.id}`)}</b><p>${t(gone ? 'backGone' : copy ? 'backCopy' : 'backQuick', { size: size(copy) })}</p></span>
      <span class="size"><bdi dir="ltr">${size(o.moves.reduce((a, m) => a + m.size, 0))}</bdi></span><button class="btn" data-back="${o.id}" ${gone ? 'disabled' : ''}>${t('undoOne')}</button></div>`;
  };
  return `<h3 class="sub" style="margin-top:24px">${t('onSsd')}</h3><p class="small" style="margin-bottom:10px">${t('onSsdLead')}</p><div class="list">${onSsd().map(row).join('')}</div>
    <div class="row" style="margin-top:12px">${btn('undo', 'undoAll')}</div>`;
}

// 1. Find the game
function game() { show(drawGame); }
function drawGame() {
  const s = S.scan;
  let result = `<div class="row">${btn('pick', 'pickGame', 'go')}</div>`;
  if (s) {
    const missing = s.gameFiles.filter((f) => !f.ok).map((f) => f.path);
    const core = s.options.find((o) => o.required);
    const bad = core.parts.filter((p) => p.state === 'missing' || p.state === 'broken').map((p) => p.path.split('/').pop());
    result = `<div class="path" dir="ltr">${esc(s.gameDir)}</div>`;
    result += bad.length ? note('bad', t('coreBad', { list: bad.join(', ') })) : note('good', t('coreGood', { n: core.paths.length, linked: core.linked }));
    if (missing.length) result += note('', t('filesMissing', { list: missing.join(', ') }));
    result += `<div class="row">${btn('pick', 'pickOther', bad.length ? 'go' : '')}</div>`;
    if (s.moved.length) result += movedList();
  }
  paint(`<h2>${t('gameTitle')}</h2><p class="lead">${t('gameLead')}</p>${result}`, {
    pick: async () => {
      const d = await call('pickGame');
      if (!d) return;
      await rescan(d);
      S.reached = 0; S.check = null;
      save();
      game();
    },
    next: () => go(1),
    undo: () => run('restore', { gameDir: S.gameDir }),
  }, false, s && !s.options.find((o) => o.required).parts.some((p) => p.state === 'missing' || p.state === 'broken') ? nextBtn('next', 'toFiles', `<bdi dir="ltr">${esc(s.gameDir)}</bdi>`) : null);
  view.querySelectorAll('[data-back]').forEach((b) => {
    b.onclick = () => run('restore', { gameDir: S.gameDir, id: b.dataset.back, paths: s.options.find((o) => o.id === b.dataset.back).paths });
  });
}

// 2. Core folders plus optional fixes
function files() { show(() => drawFiles()); }
function drawFiles(still) {
  const row = (o) => {
    const gone = !o.real;
    const state = o.missing === o.paths.length ? t('notFoundState') : gone ? t('linkedState') : `<bdi dir="ltr">${size(o.size)}</bdi>`;
    return `<label class="opt"><input type="checkbox" value="${o.id}" ${S.options.includes(o.id) && !gone ? 'checked' : ''} ${o.required || gone ? 'disabled' : ''}>
      <span><b>${t(`opt_${o.id}`)}</b><p>${t(`opt_${o.id}_about`)} ${t('from', { who: `u/${o.by}` })}</p></span><span class="size">${state}</span></label>`;
  };
  const list = (required) => `<div class="list">${S.scan.options.filter((o) => !!o.required === required).map(row).join('')}</div>`;
  const top = view.scrollTop;
  paint(`<h2>${t('filesTitle')}</h2><p class="lead">${t('filesLead')}</p>
    ${list(true)}<p class="small" style="margin:18px 0 8px">${t('optional')}</p>${list(false)}`, { next: () => go(2) }, still,
    nextBtn('next', 'toSsd', t(toMove() ? 'toMove' : 'hintFiles', { size: size(toMove()) }), toMove() > 0));
  if (still) view.scrollTop = top;
  view.querySelectorAll('.opt input').forEach((box) => {
    box.onchange = () => {
      S.options = box.checked ? [...S.options, box.value] : S.options.filter((x) => x !== box.value);
      S.check = null; S.reached = 1;
      save();
      drawFiles(true);
      view.querySelector(`[value="${box.value}"]`).focus({ preventScroll: true });
    };
  });
}

const type = (v) => v.media === 'SSD' ? (v.bus === 'NVMe' ? 'nvme' : 'ssd') : v.media === 'HDD' ? 'hdd' : 'unknownDisk';
const RANK = { nvme: 0, ssd: 1, unknownDisk: 2, hdd: 3 };
const ICONS = {
  nvme: '<rect x="1" y="7" width="22" height="10" rx="1.5"/><path d="M5 10h4v4H5zM12 10h4v4h-4zM19.5 7v10"/>',
  ssd: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 7h8M8 11h8M9 18h6"/>',
  hdd: '<rect x="3" y="2" width="18" height="20" rx="2"/><circle cx="12" cy="10" r="5.5"/><circle cx="12" cy="10" r="1"/><path d="M12 10l-5 8"/>',
  unknownDisk: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M10 9.5a2 2 0 1 1 2.5 2v1.5M12.5 16v.2"/>',
};
const badge = (k) => `<span class="badge ${k}"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg><b>${t(k)}</b> · ${t(`${k}Speed`)}</span>`;
function disk(v, adding = 0, extra = '') {
  return `<h3><bdi>${v.letter}: ${esc(v.label || '')}</bdi></h3>${badge(type(v))}<p class="small"><bdi dir="ltr">${esc(v.model || '')}</bdi></p>
    <div class="bar"><i style="width:${(v.size - v.free) / v.size * 100}%"></i><i class="new" style="width:${Math.min(adding, v.free) / v.size * 100}%"></i></div><p>${t('free', { free: size(v.free), size: size(v.size) })}</p>${extra}`;
}
const request = () => ({ gameDir: S.gameDir, destRoot: S.destRoot, options: S.options, keepOriginal: S.keep });

// 3. Destination and free space
async function ssd() {
  const ok = await waiting('waitDisks', async () => {
    [volumes, S.check] = await Promise.all([call('volumes'), S.destRoot ? call('check', request()) : null]);
    return true;
  });
  if (ok) show(drawSsd);
}
function drawSsd() {
  const c = S.check;
  const src = S.gameDir[0].toUpperCase();
  const picked = S.destRoot?.[0].toUpperCase();
  const others = volumes.filter((v) => v.letter !== src).sort((a, b) => RANK[type(a)] - RANK[type(b)] || b.free - a.free);
  const source = volumes.find((v) => v.letter === src);
  paint(`<h2>${t('ssdTitle')}</h2><p class="lead">${t('ssdLead', { gb: guide.minFreeGB, folder: guide.folderName })}</p>
    ${c ? `<div style="margin-bottom:20px"><div class="path" dir="ltr" style="margin:0">${esc(S.destRoot)}</div>${notes('bad', c.problems)}${notes('', c.warnings)}</div>` : ''}
    <p class="small" style="margin-bottom:8px">${t('moveTo')}</p>
    <div class="disks">${others.map((v) => `<button class="disk ${type(v)}" data-letter="${v.letter}" aria-pressed="${picked === v.letter}">${picked === v.letter ? `<span class="picked">${t('selected')}</span>` : ''}${disk(v, picked === v.letter ? toMove() : 0)}</button>`).join('')}</div>
    ${source ? `<p class="small" style="margin:18px 0 8px">${t('gameOn')}</p><div class="disk ${type(source)}">${disk(source)}</div>` : ''}
    <div class="row">${btn('pick', 'pickFolder')}</div>`, {
    next: () => go(3),
    pick: async () => { const d = await call('pickDest'); if (d) await setDest(d); },
  }, false, nextBtn('next', 'toMemory', c?.ready ? t('enough', { need: size(c.needed), free: size(c.dest.free) }) : t(c ? 'hintFix' : 'hintDrive'), !!c?.ready));
  view.querySelectorAll('[data-letter]').forEach((b) => { b.onclick = () => setDest(`${b.dataset.letter}:\\${guide.folderName}`).catch(fail); });
}
async function setDest(d) { S.destRoot = d; S.reached = 2; await go(2); }

// 4. Page files
async function memory() {
  const c = await waiting('waitMemory', () => call('check', request()));
  if (c) { S.check = c; show(drawMemory); }
}
function drawMemory() {
  const c = S.check;
  const gb = guide.minPagefileGB;
  const both = [c.pagefiles.source, c.pagefiles.dest].filter(Boolean);
  const card = (v, p) => {
    const text = t({ none: 'pfNone', managed: 'pfManaged', custom: 'pfCustom' }[p.mode], { gb: (p.mb / 1024).toFixed(1) });
    return `<div class="disk ${type(v)}">${disk(v, 0, `<p style="margin-top:12px"><b>${t('pfLabel')}</b> <span class="${p.ok ? 'good-t' : 'warn-t'}">${text}</span></p>${p.pendingRestart ? `<p class="small">${t('pfPending')}</p>` : ''}${p.ok ? '' : `<label class="check"><input type="checkbox" data-pf="${v.letter}" checked>${t('pfSet', { gb })}</label>`}`)}</div>`;
  };
  const low = both.some((p) => !p.ok);
  paint(`<h2>${t('memTitle')}</h2><p class="lead">${t('memLead', { gb })}</p>
    <div class="disks">${c.source ? card(c.source, c.pagefiles.source) : ''}${c.dest ? card(c.dest, c.pagefiles.dest) : ''}</div>
    ${low ? note('', t('memLow', { gb })) : note('good', t('memGood'))}
    ${both.some((p) => p.pendingRestart) ? note('', t('memPending')) : ''}
    ${notes('bad', c.problems)}
    <div class="row">${low ? (c.admin ? btn('set', 'memChange', 'go') : btn('admin', 'memAdmin', 'go')) : ''}
    ${c.canUndoPaging ? btn('undo', 'memUndo', '', !c.admin) : ''}</div>`, {
    set: async () => {
      const drives = [...view.querySelectorAll('[data-pf]:checked')].map((x) => x.dataset.pf);
      if (!drives.length) throw Object.assign(new Error('none'), { key: 'tickOne' });
      await call('setPagefile', drives);
      await go(3);
    },
    admin: () => call('relaunchAdmin'),
    undo: async () => { await call('undoPagefile'); await go(3); },
    next: () => go(4),
  }, false, nextBtn('next', low ? 'skipChange' : 'next', t(c.ready ? (low ? 'memTitle' : 'memGood') : 'hintFix'), c.ready));
}

// 5. Review, then move
async function move() {
  const c = await waiting('waitLast', () => call('check', request()));
  if (c) { S.check = c; show(drawMove); }
}
function drawMove() {
  const c = S.check;
  if (!c.items.length) {
    paint(`<h2>${t('nothingTitle')}</h2><p class="lead">${t('nothingLead')}</p><div class="row">${btn('back', 'back')}</div>`, { back: () => go(0) });
    return;
  }
  const total = size(c.moveBytes);
  const d = `${c.source?.letter}:`;
  const choice = (keep, title, about) => `<label class="opt"><input type="radio" name="keep" value="${keep}" ${S.keep === !!keep ? 'checked' : ''}><span><b>${t(title)}</b><p>${t(about, { d, size: total })}</p></span></label>`;
  paint(`<h2>${t('readyTitle', { size: total })}</h2><p class="lead">${t('readyLead')}</p>
    <p class="small tagline">${t('pathFrom')} ${c.source ? badge(type(c.source)) : ''}</p><div class="path" dir="ltr">${esc(c.gameDir)}</div><p class="small tagline">${t('pathTo')} ${c.dest ? badge(type(c.dest)) : ''}</p><div class="path" dir="ltr">${esc(S.destRoot)}</div>
    <h3 class="sub">${t('originals')}</h3><div class="list">${choice(1, 'keep', 'keepAbout')}${choice(0, 'optDrop', 'dropAbout')}</div>
    ${notes('bad', c.problems)}
    ${c.needsAdmin ? note('', t('needAdmin')) : ''}
    `, {
    start: () => run('start', request()),
    admin: () => call('relaunchAdmin'),
  }, false, nextBtn(c.needsAdmin ? 'admin' : 'start', c.needsAdmin ? 'restartAdmin' : 'start', c.ready ? timeText('estimate', eta.guess(c.source, c.dest, c.moveBytes)) : t('hintFix'), c.ready));
  view.querySelectorAll('[name=keep]').forEach((r) => { r.onchange = () => { S.keep = r.value === '1'; save(); }; });
}

// Effects
const COLORS = ['#ff9a3c', '#ff3d8b', '#ffe67a', '#25e0c8'];
const pickColor = () => COLORS[Math.random() * COLORS.length | 0];
let speed = 1; // particle speed follows the real copy speed

function particles(canvas, undo) {
  const x = canvas.getContext('2d');
  const leftward = undo !== (S.lang === 'ar');
  const dots = Array.from({ length: 70 }, () => ({ t: Math.random(), y: Math.random() - .5, v: .003 + Math.random() * .006, c: pickColor(), s: 4 + Math.random() * 9 }));
  let last = performance.now();
  (function frame(now) {
    if (!canvas.isConnected) return;
    const step = Math.min(4, Math.max(0, now - last) / 16.7); // same speed at any refresh rate
    last = now;
    requestAnimationFrame(frame);
    if (!S.motion && canvas.dataset.drawn) return;
    canvas.dataset.drawn = 1;
    const w = canvas.width = canvas.clientWidth;
    const h = canvas.height = canvas.clientHeight;
    for (const d of dots) {
      d.t = (d.t + d.v * speed * step) % 1;
      const p = leftward ? 1 - d.t : d.t;
      x.globalAlpha = Math.sin(d.t * Math.PI);
      x.fillStyle = d.c;
      x.fillRect(p * w, h / 2 + d.y * h * (.35 + .5 * Math.sin(p * Math.PI)), d.s * 1.8 * Math.max(1, speed), d.s * .6);
    }
  })(last);
}

function confetti() {
  if (!S.motion) return;
  const canvas = document.getElementById('confetti');
  const x = canvas.getContext('2d');
  const w = canvas.width = innerWidth;
  const h = canvas.height = innerHeight;
  const bits = Array.from({ length: 170 }, (_, i) => {
    const side = i % 2;
    return { x: side * w, y: h * .85, vx: (side ? -1 : 1) * (3 + Math.random() * 13), vy: -9 - Math.random() * 14, r: Math.random() * 6, s: 6 + Math.random() * 8, c: pickColor() };
  });
  let last = performance.now();
  const end = last + 4000;
  (function frame(now) {
    x.clearRect(0, 0, w, h);
    if (now > end || !S.motion) return;
    const step = Math.min(4, Math.max(0, now - last) / 16.7);
    last = now;
    for (const b of bits) {
      b.x += b.vx * step; b.y += b.vy * step; b.vy += .35 * step; b.vx *= .985 ** step; b.r += .15 * step;
      x.save(); x.translate(b.x, b.y); x.rotate(b.r); x.scale(1, Math.cos(b.r * 2));
      x.globalAlpha = Math.min(1, (end - now) / 700); x.fillStyle = b.c; x.fillRect(-b.s / 2, -b.s / 3, b.s, b.s * .66); x.restore();
    }
    requestAnimationFrame(frame);
  })(last);
}

document.getElementById('stars').innerHTML = Array.from({ length: 26 }, () => `<i style="left:${Math.random() * 100}%;top:${Math.random() * 34}%;animation-delay:-${Math.random() * 5}s"></i>`).join('');
document.addEventListener('pointerdown', (e) => {
  const b = e.target.closest('.btn');
  if (!b || b.disabled || !S.motion) return;
  const r = b.getBoundingClientRect();
  const dot = document.createElement('i');
  dot.className = 'ripple';
  dot.style.left = `${e.clientX - r.left}px`;
  dot.style.top = `${e.clientY - r.top}px`;
  dot.onanimationend = () => dot.remove();
  b.append(dot);
});
view.addEventListener('pointermove', (e) => {
  const card = e.target.closest('button.disk');
  if (!card) return;
  const r = card.getBoundingClientRect();
  card.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - .5) * 12}deg`);
  card.style.setProperty('--rx', `${(.5 - (e.clientY - r.top) / r.height) * 12}deg`);
});

let onTick = () => {};
api.onProgress((p) => onTick(p));

async function run(action, arg) {
  const undo = action === 'restore';
  const $ = (id) => document.getElementById(id);
  visit++;
  S.running = true;
  speed = 1;
  show(() => paint(`<h2>${t(undo ? 'undoTitle' : 'runTitle')}</h2>
    <div class="stage ${undo ? 'undo' : ''}" aria-hidden="true"><div class="platter"></div><canvas></canvas><div class="chip">SSD</div></div>
    <div class="pct" id="pct" dir="ltr" style="text-align:${S.lang === 'ar' ? 'right' : 'left'}">0%</div><div class="bar big"><i class="new" id="fill" style="width:0"></i></div><p class="left" id="left">&nbsp;</p><p id="what">${t('starting')}</p><p class="small" id="rate">&nbsp;</p>
    <div class="row">${btn('stop', 'stop')}</div>`, { stop: () => call('cancel') }));
  particles(view.querySelector('canvas'), undo);
  let mark = null;
  let shown = 0;
  const [from, to] = [S.check?.source, S.check?.dest];
  const timeLeft = eta.tracker(undo ? eta.guessRates(to, from) : eta.guessRates(from, to));
  onTick = (p) => {
    const pct = Math.min(100, p.overall * 100);
    $('pct').textContent = `${Math.floor(pct)}%`;
    $('fill').style.width = `${pct}%`;
    $('what').innerHTML = t(p.phase, { name: p.name, i: p.index, n: p.count });
    const now = performance.now();
    const ms = timeLeft(p, now);
    if (p.phase !== 'link' && now - shown > 1000) {
      shown = now;
      $('left').innerHTML = ms < 60000 ? t('leftSoon') : timeText('left', ms);
    }
    if (!mark || mark.key !== p.name + p.phase) mark = { key: p.name + p.phase, t: now, done: p.done };
    else if (now - mark.t > 1000) {
      const rate = Math.round((p.done - mark.done) / 1024 ** 2 / ((now - mark.t) / 1000));
      speed = Math.min(3, .6 + rate / 250);
      $('rate').innerHTML = t('rate', { done: size(p.done), total: size(p.total), speed: rate });
      mark = { ...mark, t: now, done: p.done };
    }
  };
  let result;
  let error;
  try { result = await call(action, arg); } catch (e) { error = e; }
  onTick = () => {};
  S.running = false;
  await rescan(S.gameDir).catch((e) => { error ??= e; });
  if (error) {
    show(() => paint(`<h2>${t(error.stopped ? 'stopped' : undo ? 'failUndo' : 'failMove')}</h2>
      ${error.stopped ? '' : note('bad', message(error))}
      <p class="lead" style="margin-top:18px">${t('failLead', { n: S.scan?.moved.length || 0 })}</p>
      <div class="row">${btn('again', 'again', 'go')}${btn('back', 'back')}</div>`, { again: () => undo ? run(action, arg) : go(4), back: () => go(0) }));
    return;
  }
  const back = { back: () => go(0) };
  if (undo) {
    S.reached = 0;
    // Do not offer to move a restored option again unless the user ticks it.
    S.options = S.options.filter((id) => arg.id ? id !== arg.id || id === 'ttdb' : id === 'ttdb');
    save();
    if (arg.id && S.scan.moved.length) {
      show(() => paint(`<div class="done"><img class="logo" src="logo.png" alt=""></div><h2>${t('undoneOneTitle', { name: optName(arg.id) })}</h2><p class="lead">${t('undoneOneLead', { list: '\u0000' }).replace(/<bdi[^>]*>\u0000<\/bdi>/, onSsd().map((o) => `<bdi>${esc(optName(o.id))}</bdi>`).join(S.lang === 'ar' ? '، ' : ', '))}</p><div class="row">${btn('back', 'back')}</div>`, back));
      return;
    }
    show(() => paint(`<div class="done"><img class="logo" src="logo.png" alt=""></div><h2>${t('undoneTitle')}</h2><p class="lead">${t('undoneLead', { n: result.count })}</p><div class="row">${btn('back', 'back')}</div>`, back));
    return;
  }
  const pending = [S.check?.pagefiles.source, S.check?.pagefiles.dest].some((p) => p?.pendingRestart);
  show(() => paint(`<div class="done"><img class="logo" src="logo.png" alt=""></div><h2>${t('doneTitle')}</h2><p class="lead">${t('doneLead', { size: size(result.bytes) })}</p>
    ${pending ? note('', t('doneRestart')) : ''}${notes('', result.warnings)}${note('', t('dontDelete', { path: S.destRoot }))}${arg.keepOriginal ? note('good', t('bakLeft', { d: `${S.gameDir[0].toUpperCase()}:`, size: size(result.bytes) })) : ''}
    <div class="row">${btn('back', 'back')}</div>`, back));
  confetti();
}

(async () => {
  const b = await call('boot');
  guide = b.guide;
  S.lang = b.lang;
  S.motion = b.saved?.motion ?? true;
  if (b.saved?.gameDir) {
    Object.assign(S, { destRoot: b.saved.destRoot, options: b.saved.options, keep: b.saved.keep });
    try { await rescan(b.saved.gameDir); } catch { S.gameDir = null; }
    if (S.scan) {
      S.reached = S.destRoot && toMove() ? b.saved.step : 0;
      await go(S.reached);
      return;
    }
  }
  game();
})().catch((e) => { game(); fail(e); });
