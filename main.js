const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const { exec } = require('child_process');

let mainWindow;
let tray;
let isQuitting = false;

const trayIconBase64 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAAhSURBVDhPY/z//z8DJYCJgUIwasCoAaMGjBowagA1DQAA8g8D/436t3AAAAAASUVORK5CYII=';

function runWmiCommand(psScript) {
  return new Promise((resolve, reject) => {
    const encoded = Buffer.from(psScript, 'utf16le').toString('base64');
    exec(`powershell.exe -NoProfile -ExecutionPolicy Bypass -EncodedCommand ${encoded}`, (error, stdout, stderr) => {
      if (error) return reject(stderr || error.message);
      resolve(stdout.trim());
    });
  });
}

async function setFanMode(mode) {
  const cpuVal = (mode << 16) | 0x1;
  const gpuVal = (mode << 16) | 0x8;
  const script = `
    $wmi = Get-CimInstance -Namespace root\\WMI -ClassName AcerGamingFunction
    Invoke-CimMethod -InputObject $wmi -MethodName SetGamingFanBehavior -Arguments @{ gmInput = [uint64]${cpuVal} } | Out-Null
    Invoke-CimMethod -InputObject $wmi -MethodName SetGamingFanBehavior -Arguments @{ gmInput = [uint64]${gpuVal} } | Out-Null
  `;
  return runWmiCommand(script);
}

async function setFanSpeed(cpuPercent, gpuPercent) {
  const cpuSpeedVal = (cpuPercent << 8) | 1;
  const gpuSpeedVal = (gpuPercent << 8) | 4;
  const script = `
    $wmi = Get-CimInstance -Namespace root\\WMI -ClassName AcerGamingFunction
    Invoke-CimMethod -InputObject $wmi -MethodName SetGamingFanBehavior -Arguments @{ gmInput = [uint64]0x30001 } | Out-Null
    Invoke-CimMethod -InputObject $wmi -MethodName SetGamingFanBehavior -Arguments @{ gmInput = [uint64]0x30008 } | Out-Null
    Invoke-CimMethod -InputObject $wmi -MethodName SetGamingFanSpeed -Arguments @{ gmInput = [uint64]${cpuSpeedVal} } | Out-Null
    Invoke-CimMethod -InputObject $wmi -MethodName SetGamingFanSpeed -Arguments @{ gmInput = [uint64]${gpuSpeedVal} } | Out-Null
  `;
  return runWmiCommand(script);
}

async function getSystemStats() {
  const script = `
    $wmi = Get-CimInstance -Namespace root\\WMI -ClassName AcerGamingFunction
    function Read-Sensor($id, $mask) {
      $r = Invoke-CimMethod -InputObject $wmi -MethodName GetGamingSysInfo -Arguments @{ gmInput = [uint32]$id }
      if (($r.gmOutput -band 0xFF) -eq 0) { return (($r.gmOutput -shr 8) -band $mask) } else { return 0 }
    }
    @{
      cpuTemp = Read-Sensor 0x101 0xFF
      gpuTemp = Read-Sensor 0xA01 0xFF
      sysTemp = Read-Sensor 0x301 0xFF
      cpuRpm  = Read-Sensor 0x201 0xFFFF
      gpuRpm  = Read-Sensor 0x601 0xFFFF
    } | ConvertTo-Json -Compress
  `;
  const out = await runWmiCommand(script);
  return JSON.parse(out);
}

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16)
  };
}

async function setRgbZones(zones) {
  const zoneIds = [1, 2, 4, 8];
  const calls = zones.map((hex, idx) => {
    const { r, g, b } = hexToRgb(hex);
    const packed = (((b << 24) | (g << 16) | (r << 8) | zoneIds[idx]) >>> 0);
    return `Invoke-CimMethod -InputObject $wmi -MethodName SetGamingRgbKb -Arguments @{ gmInput = [uint32]${packed} } | Out-Null`;
  }).join('\n');

  const script = `
    $wmi = Get-CimInstance -Namespace root\\WMI -ClassName AcerGamingFunction
    ${calls}
  `;
  return runWmiCommand(script);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 460,
    height: 700,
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
  try { await setFanMode(mode); return { ok: true }; }
  catch (err) { return { ok: false, error: err }; }
});

ipcMain.handle('set-fan-speed', async (_, { cpu, gpu }) => {
  try { await setFanSpeed(cpu, gpu); return { ok: true }; }
  catch (err) { return { ok: false, error: err }; }
});

ipcMain.handle('get-stats', async () => {
  try { return { ok: true, data: await getSystemStats() }; }
  catch (err) { return { ok: false, error: err }; }
});

ipcMain.handle('set-rgb', async (_, zones) => {
  try { await setRgbZones(zones); return { ok: true }; }
  catch (err) { return { ok: false, error: err }; }
});