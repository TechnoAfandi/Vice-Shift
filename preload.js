const { contextBridge, ipcRenderer } = require('electron');

const names = ['boot', 'save', 'pickGame', 'pickDest', 'scan', 'volumes', 'check', 'setPagefile', 'undoPagefile', 'relaunchAdmin', 'start', 'restore', 'cancel', 'open'];
const api = Object.fromEntries(names.map((n) => [n, (arg) => ipcRenderer.invoke(n, arg)]));
api.onProgress = (fn) => ipcRenderer.on('progress', (_e, p) => fn(p));
contextBridge.exposeInMainWorld('api', api);
