const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('mbuDesktop', Object.freeze({
  isDesktop: true,
  version: () => ipcRenderer.invoke('app:version'),
  saveFile: (name, base64) => ipcRenderer.invoke('file:save', { name: String(name), data: String(base64) }),
}));
