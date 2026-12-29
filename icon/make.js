// Draws icon.svg at every size Windows uses and packs them into renderer/icon.ico.
// Run: npx electron icon/make.js
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256];
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadURL('data:text/html,');
  const svg = `data:image/svg+xml;base64,${fs.readFileSync(path.join(__dirname, 'icon.svg')).toString('base64')}`;
  const urls = await win.webContents.executeJavaScript(`(async () => {
    const img = new Image(); img.src = ${JSON.stringify(svg)}; await img.decode();
    return ${JSON.stringify(SIZES)}.map((n) => { const c = document.createElement('canvas'); c.width = c.height = n; c.getContext('2d').drawImage(img, 0, 0, n, n); return c.toDataURL('image/png'); });
  })()`);
  const pngs = urls.map((u) => Buffer.from(u.split(',')[1], 'base64'));
  const head = Buffer.alloc(6 + 16 * pngs.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(pngs.length, 4);
  let offset = head.length;
  pngs.forEach((p, i) => {
    const at = 6 + 16 * i;
    head[at] = head[at + 1] = SIZES[i] % 256; // 0 means 256
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(p.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += p.length;
  });
  fs.writeFileSync(path.join(__dirname, '..', 'renderer', 'icon.ico'), Buffer.concat([head, ...pngs]));
  app.quit();
});
