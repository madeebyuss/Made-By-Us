const { app, BrowserWindow, shell, ipcMain, dialog } = require('electron');
const path = require('path'), fs = require('fs');
const DEV_URL = process.env.ELECTRON_START_URL || '';
const DIST = path.join(__dirname, '..', 'apps', 'admin', 'dist');
const trusted = (u) => { try { const x = new URL(u); return DEV_URL ? x.origin === new URL(DEV_URL).origin : x.protocol === 'file:' && path.resolve(decodeURIComponent(x.pathname.replace(/^\/([A-Za-z]:)/, '$1'))).startsWith(DIST); } catch { return false; } };
if (!app.requestSingleInstanceLock()) app.quit();
function createWindow() {
  const win = new BrowserWindow({ width: 1360, height: 860, minWidth: 1024, minHeight: 680, show: false, backgroundColor: '#0F172A', title: 'Made By Us Admin', icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, allowRunningInsecureContent: false } });
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!trusted(url)) e.preventDefault(); });
  win.webContents.session.setPermissionRequestHandler((_wc, _p, cb) => cb(false));
  DEV_URL ? win.loadURL(DEV_URL) : win.loadFile(path.join(DIST, 'index.html'));
}
ipcMain.handle('app:version', (e) => (trusted(e.senderFrame.url) ? app.getVersion() : null));
ipcMain.handle('file:save', async (e, { name, data } = {}) => { // validated; not used by the UI yet
  if (!trusted(e.senderFrame.url)) return { ok: false, error: 'untrusted sender' };
  const base = path.basename(String(name || '')); if (!/^[\w\- .]{1,120}\.(csv|pdf|json)$/i.test(base)) return { ok: false, error: 'invalid file name' };
  if (typeof data !== 'string' || data.length > 35e6) return { ok: false, error: 'invalid data' };
  const r = await dialog.showSaveDialog({ defaultPath: base }); if (r.canceled || !r.filePath) return { ok: false, canceled: true };
  fs.writeFileSync(r.filePath, Buffer.from(data, 'base64')); return { ok: true };
});
app.whenReady().then(createWindow);
app.on('second-instance', () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
