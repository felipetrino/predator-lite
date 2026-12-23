const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, dialog, powerMonitor, globalShortcut } = require('electron');
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');

const powershellPath = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
// Ambiente fixo: as variaveis do usuario poderiam carregar modulos ou DLLs no PowerShell elevado
const POWERSHELL_ENV = {
  SystemRoot: 'C:\\Windows',
  windir: 'C:\\Windows',
  PATH: 'C:\\Windows\\System32;C:\\Windows',
  PSModulePath: 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\Modules'
};
const PROGRAM_FILES = 'C:\\Program Files\\';
const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;
const FAN_AUTO = 1;
const FAN_MAX = 2;
const FAN_MANUAL = 3;
const MIN_FAN_SPEED = 30;
const WMI_TIMEOUT_MS = 10000;
const POLL_MS = 3000;
const HISTORY_MS = 5 * 60 * 1000;
const CURVE_TEMPS = [50, 60, 70, 80];
const CRITICAL_TEMP = 90;   // acima disso: Max
const RECOVER_TEMP = 85;    // volta para a curva abaixo disso
const TASK_NAME = 'PredatorLite';
const BUTTON_KEY = 'F24';
const BUTTON_SCAN = 0xE075;  // codigo do botao do PredatorSense no PH315-52
const F24_SCAN = 0x76;
const EFFECTS = { static: 0, breath: 1, neon: 2, wave: 3, shifting: 4, zoom: 5 };

// Perfis prontos. A 85 graus a curva chega a 100% em todos.
const PROFILES = {
  silent: { mode: 'curve', curve: [30, 30, 45, 65] },
  balanced: { mode: 'auto' },
  game: { mode: 'curve', curve: [45, 60, 80, 100] }
};

const DEFAULTS = {
  fanMode: 'auto',
  profile: 'balanced',
  manual: { cpu: 50, gpu: 50 },
  curve: [30, 45, 65, 85],
  lighting: null,        // null = nao mexer no teclado
  kbTimeout: null,       // null = nao mexer
  startWithWindows: false,
  predatorButton: false
};

// So administradores podem alterar o que esta em Program Files
const isProtectedInstall = () =>
  app.isPackaged && process.execPath.toLowerCase().startsWith(PROGRAM_FILES.toLowerCase());

let settings = structuredClone(DEFAULTS);
let mainWindow;
let tray;
let isQuitting = false;
let fansOverridden = false;
let commandQueue = Promise.resolve();
let history = [];
let pollTimer = null;
let curveState = { cpu: null, gpu: null, critical: false, failsafe: false };

/* ---------- Configuracoes ---------- */

// O app roda elevado: gravar em %APPDATA% permitiria redirecionar a escrita com um link
function protectUserData() {
  if (!isProtectedInstall()) return;
  const dir = path.join(PROGRAM_FILES, 'PredatorLite Data');
  fs.mkdirSync(dir, { recursive: true });
  app.setPath('userData', dir);
}

const settingsPath = () => path.join(app.getPath('userData'), 'settings.json');

const isSpeed = (v) => Number.isInteger(v) && v >= MIN_FAN_SPEED && v <= 100;
const isCurve = (c) =>
  Array.isArray(c) && c.length === CURVE_TEMPS.length &&
  c.every(isSpeed) && c.every((v, i) => i === 0 || v >= c[i - 1]);
const isLighting = (l) =>
  !!l && Object.hasOwn(EFFECTS, l.effect) &&
  Array.isArray(l.zones) && l.zones.length === 4 && l.zones.every((h) => HEX_COLOR_REGEX.test(h)) &&
  HEX_COLOR_REGEX.test(l.color) &&
  Number.isInteger(l.speed) && l.speed >= 1 && l.speed <= 9 &&
  Number.isInteger(l.brightness) && l.brightness >= 10 && l.brightness <= 100 &&
  (l.direction === 1 || l.direction === 2);

function loadSettings() {
  try {
    const saved = JSON.parse(fs.readFileSync(settingsPath(), 'utf8'));
    for (const key of Object.keys(DEFAULTS)) {
      if (Object.hasOwn(saved, key)) settings[key] = saved[key];
    }
  } catch { /* primeira execucao ou arquivo corrompido */ }
  if (!['auto', 'max', 'manual', 'curve'].includes(settings.fanMode)) settings.fanMode = 'auto';
  if (settings.profile !== 'custom' && !Object.hasOwn(PROFILES, settings.profile)) settings.profile = 'custom';
  if (typeof settings.kbTimeout !== 'boolean') settings.kbTimeout = null;
  settings.startWithWindows = settings.startWithWindows === true;
  settings.predatorButton = settings.predatorButton === true;
  if (!isCurve(settings.curve)) settings.curve = [...DEFAULTS.curve];
  if (!isSpeed(settings.manual?.cpu) || !isSpeed(settings.manual?.gpu)) settings.manual = { ...DEFAULTS.manual };
  if (!isLighting(settings.lighting)) settings.lighting = null;
}

function saveSettings() {
  try {
    fs.writeFileSync(settingsPath(), JSON.stringify(settings, null, 2));
  } catch (err) {
    console.error('Failed to save settings:', err);
  }
}

/* ---------- PowerShell ---------- */

function runPowerShell(psScript) {
  return new Promise((resolve, reject) => {
    const fullScript = `
      $ErrorActionPreference = 'Stop'
      $ProgressPreference = 'SilentlyContinue'
      try {
        ${psScript}
      } catch {
        [Console]::Error.WriteLine($_.Exception.Message)
        exit 1
      }
    `;
    const encoded = Buffer.from(fullScript, 'utf16le').toString('base64');
    execFile(
      powershellPath,
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { timeout: WMI_TIMEOUT_MS, windowsHide: true, env: POWERSHELL_ENV },
      (error, stdout, stderr) => {
        if (error) {
          if (error.killed) return reject('WMI command timed out');
          return reject(stderr.trim() || error.message);
        }
        resolve(stdout.trim());
      }
    );
  });
}

// Comandos de escrita rodam um de cada vez, na ordem em que chegam
function enqueue(task) {
  const result = commandQueue.then(task);
  commandQueue = result.catch(() => {});
  return result;
}

const gaming = '$wmi = Get-CimInstance -Namespace root\\WMI -ClassName AcerGamingFunction';
const call = (method, value) =>
  `Invoke-CimMethod -InputObject $wmi -MethodName ${method} -Arguments @{ gmInput = ${value} } | Out-Null`;

/* ---------- Ventoinhas ---------- */

// Bits 0 e 3 escolhem CPU e GPU; o modo da CPU fica nos bits 16-17 e o da GPU nos bits 22-23.
// Auto = 0x410009, Max = 0x820009, Manual = 0xC30009
const fanBehavior = (mode) =>
  call('SetGamingFanBehavior', `[uint64]${(mode << 22) | (mode << 16) | 0x9}`);

function writeFanMode(mode) {
  if (mode !== FAN_AUTO) fansOverridden = true;
  return enqueue(() => runPowerShell([gaming, fanBehavior(mode)].join('\n')));
}

function writeFanSpeed(cpu, gpu) {
  fansOverridden = true;
  return enqueue(() => runPowerShell([
    gaming,
    fanBehavior(FAN_MANUAL),
    call('SetGamingFanSpeed', `[uint64]${(cpu << 8) | 1}`),
    call('SetGamingFanSpeed', `[uint64]${(gpu << 8) | 4}`)
  ].join('\n')));
}

// A curva do perfil nao substitui a curva personalizada
const activeCurve = () => PROFILES[settings.profile]?.curve || settings.curve;

function interpolate(temp) {
  const temps = [...CURVE_TEMPS, RECOVER_TEMP];
  const speeds = [...activeCurve(), 100];
  if (temp <= temps[0]) return speeds[0];
  for (let i = 1; i < temps.length; i++) {
    if (temp <= temps[i]) {
      const ratio = (temp - temps[i - 1]) / (temps[i] - temps[i - 1]);
      return Math.round(speeds[i - 1] + ratio * (speeds[i] - speeds[i - 1]));
    }
  }
  return 100;
}

// Curva e manual precisam da temperatura: acima de 90 graus passam para Max
const needsTemperature = () => ['curve', 'manual'].includes(settings.fanMode);

const resetCurveState = () => { curveState = { cpu: null, gpu: null, critical: false, failsafe: false }; };

// Sem leitura confiavel, devolve o controle ao firmware
async function curveFailsafe() {
  if (curveState.failsafe) return;
  await writeFanMode(FAN_AUTO);
  resetCurveState();
  curveState.failsafe = true;
}

async function regulateFans(stats) {
  if (!needsTemperature()) return;
  const cpuTemp = stats?.cpuTemp;
  if (!(cpuTemp > 0)) return curveFailsafe();
  const gpuTemp = stats.gpuTemp > 0 ? stats.gpuTemp : cpuTemp;
  const hottest = Math.max(cpuTemp, gpuTemp);

  if (hottest >= CRITICAL_TEMP || (curveState.critical && hottest > RECOVER_TEMP)) {
    if (!curveState.critical) {
      await writeFanMode(FAN_MAX);
      resetCurveState();
      curveState.critical = true;
    }
    return;
  }

  const manual = settings.fanMode === 'manual';
  const cpu = manual ? settings.manual.cpu : interpolate(cpuTemp);
  const gpu = manual ? settings.manual.gpu : interpolate(gpuTemp);
  // A curva sobe na hora; so desce se a diferenca for de 5% ou mais
  const changed = (next, last) =>
    last === null || (manual ? next !== last : next > last + 2 || next <= last - 5);
  if (curveState.critical || curveState.failsafe || changed(cpu, curveState.cpu) || changed(gpu, curveState.gpu)) {
    await writeFanSpeed(cpu, gpu);
    curveState = { cpu, gpu, critical: false, failsafe: false };
  }
}

async function applyFans() {
  resetCurveState();
  if (settings.fanMode === 'max') return writeFanMode(FAN_MAX);
  if (settings.fanMode === 'auto') return writeFanMode(FAN_AUTO);
  return regulateFans(await readStats());
}

async function setFan(next) {
  if (next.mode === 'manual') {
    if (!isSpeed(next.cpu) || !isSpeed(next.gpu)) throw `Fan speed must be between ${MIN_FAN_SPEED} and 100`;
    settings.manual = { cpu: next.cpu, gpu: next.gpu };
    settings.profile = 'custom';
  } else if (next.mode === 'curve') {
    if (!isCurve(next.curve)) throw 'Invalid curve: values cannot decrease';
    settings.curve = [...next.curve];
    settings.profile = 'custom';
  } else if (next.mode === 'auto') {
    settings.profile = 'balanced';
  } else if (next.mode === 'max') {
    settings.profile = 'custom';
  } else {
    throw 'Invalid mode';
  }
  settings.fanMode = next.mode;
  saveSettings();
  await applyFans();
}

async function setProfile(name) {
  if (!Object.hasOwn(PROFILES, name)) throw 'Invalid profile';
  settings.profile = name;
  settings.fanMode = PROFILES[name].mode;
  saveSettings();
  await applyFans();
}

/* ---------- Sensores ---------- */

async function readStats() {
  const script = `
    ${gaming}
    function Read-Sensor($id, $mask) {
      $r = Invoke-CimMethod -InputObject $wmi -MethodName GetGamingSysInfo -Arguments @{ gmInput = [uint32]$id }
      if (($r.gmOutput -band 0xFF) -eq 0) { return (($r.gmOutput -shr 8) -band $mask) } else { return $null }
    }
    @{
      cpuTemp = Read-Sensor 0x101 0xFF
      gpuTemp = Read-Sensor 0xA01 0xFF
      sysTemp = Read-Sensor 0x301 0xFF
      cpuRpm  = Read-Sensor 0x201 0xFFFF
      gpuRpm  = Read-Sensor 0x601 0xFFFF
    } | ConvertTo-Json -Compress
  `;
  return JSON.parse(await runPowerShell(script));
}

function send(channel, data) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, data);
}

// Le os sensores com a janela visivel ou quando as ventoinhas dependem da temperatura
async function poll() {
  const visible = mainWindow && mainWindow.isVisible() && !mainWindow.isMinimized();
  if (visible || needsTemperature()) {
    let stats = null;
    try {
      stats = await readStats();
    } catch (err) {
      console.error('Failed to read sensors:', err);
    }
    const now = Date.now();
    if (stats) history.push({ t: now, cpu: stats.cpuTemp, gpu: stats.gpuTemp });
    history = history.filter((p) => now - p.t <= HISTORY_MS);
    send('stats', { stats, history });
    try {
      await regulateFans(stats);
    } catch (err) {
      console.error('Failed to adjust the fans:', err);
    }
  }
  if (!isQuitting) pollTimer = setTimeout(poll, POLL_MS);
}

/* ---------- Teclado ---------- */

function hexToRgb(hex) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

function writeLighting(l) {
  const mode = EFFECTS[l.effect];
  const payload = new Array(16).fill(0);
  payload[0] = mode;
  payload[2] = l.brightness;
  if (mode !== 0) {
    const [r, g, b] = hexToRgb(l.color);
    payload[1] = l.speed;
    payload[3] = mode === 3 ? 8 : 0;
    payload[4] = l.direction;
    payload.splice(5, 3, r, g, b);
    payload[9] = 1;
  }
  const lines = [gaming, call('SetGamingKBBacklight', `([byte[]](${payload.join(',')}))`)];
  if (mode === 0) {
    l.zones.forEach((hex, i) => {
      const [r, g, b] = hexToRgb(hex);
      const packed = ((b << 24) | (g << 16) | (r << 8) | (1 << i)) >>> 0;
      lines.push(call('SetGamingRgbKb', `[uint32]${packed}`));
    });
  }
  return enqueue(() => runPowerShell(lines.join('\n')));
}

async function setLighting(lighting) {
  if (!isLighting(lighting)) throw 'Invalid lighting';
  await writeLighting(lighting);
  settings.lighting = lighting;
  saveSettings();
}

// Testado no PH315-52: para reativar, o byte do brilho precisa ir junto (0x1E6400088402).
// Para desativar, o valor aceito e 0x88402.
function writeKbTimeout(enabled) {
  return enqueue(() => runPowerShell(`
    $apge = Get-CimInstance -Namespace root\\WMI -ClassName APGeAction
    function Read-Kb { (Invoke-CimMethod -InputObject $apge -MethodName GetFunction -Arguments @{ uiInput = [uint32]0x88401 }).uiOutput }
    $value = [uint64]0x88402
    if (${enabled ? '$true' : '$false'}) {
      $brightness = [uint64](((Read-Kb) -shr 32) -band 0xFF)
      if ($brightness -eq 0) { $brightness = [uint64]100 }
      $value = [uint64]0x1E0000088402 -bor ($brightness -shl 32)
    }
    Invoke-CimMethod -InputObject $apge -MethodName SetFunction -Arguments @{ uiInput = $value } | Out-Null
    Start-Sleep -Seconds 2
    $on = (((Read-Kb) -shr 40) -band 0xFF) -ne 0
    if ($on -ne ${enabled ? '$true' : '$false'}) { throw 'The firmware did not apply the keyboard setting' }
  `));
}

async function setKbTimeout(enabled) {
  if (typeof enabled !== 'boolean') throw 'Invalid value';
  await writeKbTimeout(enabled);
  settings.kbTimeout = enabled;
  saveSettings();
}

/* ---------- Iniciar com o Windows ---------- */

// O PowerShell tambem trata aspas tipograficas como aspas simples
const psQuote = (s) => `'${s.replace(/['\u2018\u2019\u201A\u201B]/g, '$&$&')}'`;

async function setStartup(enabled) {
  if (typeof enabled !== 'boolean') throw 'Invalid value';
  // A tarefa roda elevada sem UAC: o .exe nao pode estar numa pasta que o usuario altera
  if (enabled && !isProtectedInstall()) throw 'Only available in C:\\Program Files. Uninstall the app, then install it again with the setup .exe';
  const script = enabled
    ? `
      $user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
      $action = New-ScheduledTaskAction -Execute ${psQuote(process.execPath)} -Argument '--hidden'
      $trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
      $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Highest
      $options = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero)
      Register-ScheduledTask -TaskName '${TASK_NAME}' -Action $action -Trigger $trigger -Principal $principal -Settings $options -Force | Out-Null
    `
    : `Get-ScheduledTask | Where-Object TaskName -eq '${TASK_NAME}' | Unregister-ScheduledTask -Confirm:$false`;
  await enqueue(() => runPowerShell(script));
  settings.startWithWindows = enabled;
  saveSettings();
}

/* ---------- Botao do PredatorSense ---------- */

// O Windows troca o codigo do botao por F24 (Scancode Map), uma tecla que o app consegue registrar.
// Formato: 8 bytes zerados, quantidade de entradas, entradas (novo, original) e uma entrada final zerada.
function remapButton(bytes, enabled) {
  const map = Buffer.from(bytes);
  const entries = [];
  if (map.length) {
    const count = map.length >= 16 ? map.readUInt32LE(8) : 0;
    if (count < 1 || map.length < 12 + count * 4) throw 'Windows has an unknown key remap. Nothing was changed';
    for (let i = 0; i < count - 1; i++) entries.push(map.readUInt32LE(12 + i * 4));
  }
  const ours = ((BUTTON_SCAN << 16) | F24_SCAN) >>> 0;
  const kept = entries.filter((e) => (enabled ? e >>> 16 !== BUTTON_SCAN : e !== ours));
  if (enabled) kept.push(ours);
  if (!kept.length) return [];
  const out = Buffer.alloc(16 + kept.length * 4);
  out.writeUInt32LE(kept.length + 1, 8);
  kept.forEach((e, i) => out.writeUInt32LE(e, 12 + i * 4));
  return [...out];
}

function writeButton(enabled) {
  const open = (write) =>
    `$key = [Microsoft.Win32.Registry]::LocalMachine.OpenSubKey('SYSTEM\\CurrentControlSet\\Control\\Keyboard Layout', $${write})`;
  return enqueue(async () => {
    const current = await runPowerShell(`${open(false)}; $key.GetValue('Scancode Map') -join ','`);
    const next = remapButton(current ? current.split(',').map(Number) : [], enabled);
    if (next.join() === current) return;
    await runPowerShell(`${open(true)}; ${next.length
      ? `$key.SetValue('Scancode Map', [byte[]](${next.join(',')}), 'Binary')`
      : "$key.DeleteValue('Scancode Map', $false)"}`);
  });
}

function listenButton(enabled) {
  if (!enabled) return globalShortcut.unregister(BUTTON_KEY);
  if (!globalShortcut.isRegistered(BUTTON_KEY) && !globalShortcut.register(BUTTON_KEY, showWindow)) {
    throw 'Another program is already using the F24 key';
  }
}

async function setButton(enabled) {
  if (typeof enabled !== 'boolean') throw 'Invalid value';
  listenButton(enabled);
  try {
    await writeButton(enabled);
  } catch (err) {
    listenButton(settings.predatorButton);
    throw err;
  }
  settings.predatorButton = enabled;
  saveSettings();
}

// Reaplica tudo ao abrir e ao voltar da suspensao
async function applySaved() {
  const tasks = [];
  if (settings.kbTimeout !== null) tasks.push(() => writeKbTimeout(settings.kbTimeout));
  if (settings.lighting) tasks.push(() => writeLighting(settings.lighting));
  if (settings.fanMode !== 'auto') tasks.push(applyFans);
  for (const task of tasks) {
    try { await task(); } catch (err) { console.error('Failed to reapply:', err); }
  }
}

/* ---------- Janela e bandeja ---------- */

function getAppIcon() {
  return nativeImage.createFromPath(path.join(__dirname, 'assets', 'icon.png'));
}

function showWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function createWindow() {
  mainWindow = new BrowserWindow({
    icon: getAppIcon(),
    width: 460,
    height: 760,
    resizable: false,
    autoHideMenuBar: true,
    backgroundColor: '#0f1115',
    show: !process.argv.includes('--hidden'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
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

function refreshTray() {
  const item = (label, checked, action) => ({
    label,
    type: 'checkbox',
    checked,
    click: async () => {
      try {
        await action();
      } catch (err) {
        dialog.showErrorBox('PredatorLite', String(err));
      }
      publishState();
    }
  });
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open', click: showWindow },
    { type: 'separator' },
    item('Silent', settings.profile === 'silent', () => setProfile('silent')),
    item('Balanced', settings.profile === 'balanced', () => setProfile('balanced')),
    item('Game', settings.profile === 'game', () => setProfile('game')),
    item('Max (Turbo)', settings.fanMode === 'max', () => setFan({ mode: 'max' })),
    { type: 'separator' },
    { label: 'Exit', click: () => app.quit() }
  ]));
}

function createTray() {
  const icon = getAppIcon();
  tray = new Tray(icon.isEmpty() ? icon : icon.resize({ width: 32, height: 32, quality: 'best' }));
  tray.setToolTip('PredatorLite');
  tray.on('double-click', showWindow);
  refreshTray();
}

function publishState() {
  refreshTray();
  send('state', settings);
}

/* ---------- IPC ---------- */

function handle(channel, fn) {
  ipcMain.handle(channel, async (_, arg) => {
    try {
      await fn(arg);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: String(err) };
    } finally {
      publishState();
    }
  });
}

function registerIpcHandlers() {
  ipcMain.handle('get-state', () => ({ settings, history }));
  handle('set-fan', (next) => setFan(next || {}));
  handle('set-profile', setProfile);
  handle('set-lighting', setLighting);
  handle('set-kb-timeout', setKbTimeout);
  handle('set-startup', setStartup);
  handle('set-button', setButton);
}

protectUserData();

if (process.argv.includes('--remove-button')) {
  // Chamado pelo desinstalador: devolve o botao ao normal, sem abrir janela
  writeButton(false)
    .catch((err) => console.error('Failed to restore the button:', err))
    .finally(() => app.exit());
} else if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // Sem o .exe, um ID proprio evita que o Windows use o icone do atalho da versao instalada
  app.setAppUserModelId(app.isPackaged ? 'com.felipetrino.predatorlite' : 'com.felipetrino.predatorlite.dev');
  app.on('second-instance', showWindow);
  app.on('before-quit', () => { isQuitting = true; clearTimeout(pollTimer); });

  // Antes de encerrar, devolve as ventoinhas ao modo Auto (a escolha continua salva)
  app.on('will-quit', (event) => {
    if (!fansOverridden) return;
    event.preventDefault();
    writeFanMode(FAN_AUTO)
      .catch((err) => console.error('Failed to restore Auto mode:', err))
      .finally(() => { fansOverridden = false; app.quit(); });
  });

  app.whenReady().then(async () => {
    loadSettings();
    registerIpcHandlers();
    createWindow();
    createTray();
    try { listenButton(settings.predatorButton); } catch (err) { console.error(err); }
    powerMonitor.on('resume', () => applySaved());
    await applySaved();
    poll();
  });
}
