const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const { execFile } = require('child_process');

let mainWindow;
let tray;
let isQuitting = false;

const powershellPath = path.join(
  process.env.SystemRoot || 'C:\\Windows',
  'System32',
  'WindowsPowerShell',
  'v1.0',
  'powershell.exe'
);

const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;

function getAppIcon() {
  const iconPath = path.join(__dirname, 'assets', 'icon.png');
  const icon = nativeImage.createFromPath(iconPath);
  if (icon.isEmpty()) {
    console.error('Icone vazio ou nao encontrado em:', iconPath);
  }
  return icon;
}

function runWmiCommand(psScript) {
  return new Promise((resolve, reject) => {
    const encoded = Buffer.from(psScript, 'utf16le').toString('base64');
    execFile(
      powershellPath,
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      (error, stdout, stderr) => {
        if (error) return reject(stderr || error.message);
        resolve(stdout.trim());
      }
    );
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
    icon: getAppIcon(),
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
  const appIcon = getAppIcon();
  const icon = appIcon.isEmpty()
    ? appIcon
    : appIcon.resize({ width: 32, height: 32, quality: 'best' });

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

app.setAppUserModelId('com.felipetrino.predatorlite');

app.whenReady().then(() => {
  createWindow();
  createTray();
});

ipcMain.handle('set-fan-mode', async (_, mode) => {
  if (mode !== 1 && mode !== 2) {
    return { ok: false, error: 'Invalid fan mode' };
  }
  try { await setFanMode(mode); return { ok: true }; }
  catch (err) { return { ok: false, error: err }; }
});

ipcMain.handle('set-fan-speed', async (_, { cpu, gpu } = {}) => {
  if (
    !Number.isInteger(cpu) || cpu < 0 || cpu > 100 ||
    !Number.isInteger(gpu) || gpu < 0 || gpu > 100
  ) {
    return { ok: false, error: 'Invalid fan speed' };
  }
  try { await setFanSpeed(cpu, gpu); return { ok: true }; }
  catch (err) { return { ok: false, error: err }; }
});

ipcMain.handle('get-stats', async () => {
  try { return { ok: true, data: await getSystemStats() }; }
  catch (err) { return { ok: false, error: err }; }
});

ipcMain.handle('set-rgb', async (_, zones) => {
  if (
    !Array.isArray(zones) ||
    zones.length !== 4 ||
    !zones.every((hex) => typeof hex === 'string' && HEX_COLOR_REGEX.test(hex))
  ) {
    return { ok: false, error: 'Invalid RGB zones' };
  }
  try { await setRgbZones(zones); return { ok: true }; }
  catch (err) { return { ok: false, error: err }; }
});