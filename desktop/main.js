const { app, BrowserWindow, shell } = require('electron');
const path = require('path');

const APP_URL = 'https://outerspace-ai-agent.vercel.app/';

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 420,
    minHeight: 600,
    title: 'Outerspace AI Agent',
    backgroundColor: '#0E0E10',
    icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  win.loadURL(APP_URL);

  win.webContents.setWindowOpenHandler(({ url }) => {
    const allowed = /^https:\/\/(outerspace-ai-agent\.vercel\.app|accounts\.google\.com|vxyjtyqeldjbvozaqbvi\.supabase\.co)\b/i;
    if (allowed.test(url)) return { action: 'allow' };
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
