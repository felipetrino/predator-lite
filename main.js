const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const { exec } = require('child_process');

let mainWindow;
let tray;
let isQuitting = false;

const trayIconBase64 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAAhSURBVDhPY/z//z8DJYCJgUIwasCoAaMGjBowagA1DQAA8g8D/436t3AAAAAASUVORK5CYII=';

function runWmiCommand(psScript) {
  return new Promise((resolve, reject) => {
    const command = `powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "${psScript.replace(/\n/g, '; ')}"`;
    exec(command, (error, stdout, stderr) => {
      if (error) return reject(stderr || error.message);
      resolve(stdout.trim());
    });
  });
}

async function setFanMode(mode) {
  const cpuVal = (mode << 16) | 0x1;
  const gpuVal = (mode << 16) | 0x8;
  const script = `
    $wmi = Get-CimInstance -Namespace root\\WMI -ClassName AcerGamingFunction;
    Invoke-CimMethod -InputObject $wmi -MethodName SetGamingFanBehavior -Arguments @{ gmInput = [uint64]${cpuVal} } | Out-Null;
    Invoke-CimMethod -InputObject $wmi -MethodName SetGamingFanBehavior -Arguments @{ gmInput = [uint64]${gpuVal} } | Out-Null;
  `;
  return runWmiCommand(script);
}

async function setFanSpeed(cpuPercent, gpuPercent) {
  const cpuSpeedVal = (cpuPercent << 8) | 1;
  const gpuSpeedVal = (gpuPercent << 8) | 4;
  const script = `
    $wmi = Get-CimInstance -Namespace root\\WMI -ClassName AcerGamingFunction;
    Invoke-CimMethod -InputObject $wmi -MethodName SetGamingFanBehavior -Arguments @{ gmInput = [uint64]0x30001 } | Out-Null;
    Invoke-CimMethod -InputObject $wmi -MethodName SetGamingFanBehavior -Arguments @{ gmInput = [uint64]0x30008 } | Out-Null;
    Invoke-CimMethod -InputObject $wmi -MethodName SetGamingFanSpeed -Arguments @{ gmInput = [uint64]${cpuSpeedVal} } | Out-Null;
    Invoke-CimMethod -InputObject $wmi -MethodName SetGamingFanSpeed -Arguments @{ gmInput = [uint64]${gpuSpeedVal} } | Out-Null;
  `;
  return runWmiCommand(script);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 440,
    height: 480,
    resizable: false,
    autoHideMenuBar: true,
    backgroundColor: '#0f1115',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadFile('index.html');

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
}

function createTray() {
  const icon = nativeImage.createFromDataURL(trayIconBase64);
  tray = new Tray(icon);
  tray.setToolTip('PredatorLite');

  const contextMenu = Menu.buildFromTemplate([
    { label: 'Abrir / Open', click: () => mainWindow.show() },
    { type: 'separator' },
    { label: 'Auto', click: () => setFanMode(1) },
    { label: 'Max (Turbo)', click: () => setFanMode(2) },
    { type: 'separator' },
    { label: 'Sair / Exit', click: () => { isQuitting = true; app.quit(); } }
  ]);

  tray.setContextMenu(contextMenu);
  tray.on('double-click', () => mainWindow.show());
}

app.whenReady().then(() => {
  createWindow();
  createTray();
});

ipcMain.handle('set-fan-mode', async (_, mode) => {
  try {
    await setFanMode(mode);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err };
  }
});

ipcMain.handle('set-fan-speed', async (_, { cpu, gpu }) => {
  try {
    await setFanSpeed(cpu, gpu);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err };
  }
});
