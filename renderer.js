const TEXT = {
  starting: 'Reading sensors...',
  ready: 'Ready',
  applying: 'Applying...',
  done: 'Applied.',
  none: '--',
  errorPrefix: 'Not applied. '
};
const NOTICES = {
  hot: '90 °C reached. Fans stay at Max until it cools to 85 °C.',
  noSensor: 'No CPU reading, so fans are in Auto. Try restarting PredatorLite.',
  failed: 'The fans did not accept the last command. Choose the mode again.',
  noReading: 'No sensor reading. Restart PredatorLite if this continues.'
};
const HOT_TEMP = 90;
const DONE_MS = 4000;
const UNUSED_IN = { auto: 'Not used in Auto', max: 'Not used in Max', manual: 'Not used in Manual' };
const NOT_YET = 'Not in use yet';
const PRESETS = { silent: 'Silent', game: 'Game' }; // profiles with their own curve

const $ = (id) => document.getElementById(id);
const api = window.predatorAPI;
const zoneInputs = ['zone1', 'zone2', 'zone3', 'zone4'].map($);
const color = (name) => getComputedStyle(document.documentElement).getPropertyValue(name);
const curveInputs = ['curve0', 'curve1', 'curve2', 'curve3'].map($);
const tabs = [...document.querySelectorAll('[data-tab]')];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const faderValues = () => curveInputs.map((i) => Number(i.value));
const manualValues = () => ({ cpu: Number($('cpuSlider').value), gpu: Number($('gpuSlider').value) });

let saved = null;        // last state sent by the main process
let editing = null;       // 'curve' or 'manual': open for editing, but not in use yet
let fansReported = false; // the bottom bar already reports the last fan command
let hasReading = null;   // null = sensors not read yet
let doneTimer = null;

function mark(button, on) {
  button.classList.toggle('active', on);
  button.setAttribute('aria-pressed', on);
}

function updateOutputs() {
  document.querySelectorAll('output[for]').forEach((out) => {
    const id = out.getAttribute('for');
    const { value, min, max } = $(id);
    out.textContent = id === 'speed' ? value : `${value}%`;
    $(id).setAttribute('aria-valuetext', out.textContent);
    $(id).style.setProperty('--fill', `${((value - min) / (max - min)) * 100}%`);
  });
  updateActions();
}

function updateEffectFields() {
  const effect = $('effect').value;
  $('zonesBox').hidden = effect !== 'static';
  $('colorBox').hidden = !['breath', 'shifting', 'zoom'].includes(effect);
  $('motionBox').hidden = effect === 'static';
  $('directionBox').hidden = !['wave', 'shifting'].includes(effect);
}

function setAction(button, { text, on = false, pending = false }) {
  button.textContent = text;
  button.classList.toggle('pending', pending);
  button.classList.toggle('active', on && !pending);
  button.setAttribute('aria-pressed', on);
}

const customCurveOn = () => saved.fanMode === 'curve' && !PRESETS[saved.profile];
const curveOpen = () => editing === 'curve' || customCurveOn();
const manualOpen = () => editing === 'manual' || saved.fanMode === 'manual';

// Writing the same text again would make a screen reader repeat the notice
function setText(id, text) {
  if ($(id).textContent !== text) $(id).textContent = text;
}

// The buttons say whether what is on screen is in use or still has to be applied
function updateActions() {
  if (!saved) return;
  const curveOn = customCurveOn();
  const curveEdited = curveOn && !same(faderValues(), saved.curve);
  const preset = !curveOpen() && saved.fanMode === 'curve' && PRESETS[saved.profile];
  setText('curveTitle', `${preset || 'Custom'} curve`);
  setText('curveHint', editing === 'curve' ? NOT_YET : curveOn ? 'Set by you'
    : preset ? 'To set your own, choose Custom curve' : UNUSED_IN[saved.fanMode]);
  // Custom curve is already lit at the top: this button only stands out when there is something to apply
  $('btnCurve').hidden = !curveOpen();
  $('btnCurve').textContent = editing === 'curve' ? 'Use custom curve' : curveEdited ? 'Apply changes' : 'In use';
  $('btnCurve').classList.toggle('pending', editing === 'curve' || curveEdited);
  const manualOn = saved.fanMode === 'manual';
  const manualEdited = manualOn && !same(manualValues(), saved.manual);
  setText('manualHint', editing === 'manual' ? NOT_YET : 'One fixed speed for each fan');
  setAction($('btnManual'), {
    text: editing === 'manual' ? 'Use manual' : manualEdited ? 'Apply changes' : manualOn ? 'In use' : 'Set manually',
    on: manualOn,
    pending: editing === 'manual' || manualEdited
  });
  const lightingEdited = !same(currentLighting(), saved.lighting);
  $('btnRgb').textContent = saved.lighting && lightingEdited ? 'Apply changes' : saved.lighting ? 'In use' : 'Apply';
  $('btnRgb').classList.toggle('pending', lightingEdited);
}

function showNotice() {
  // A failure shows up in one place only
  const protection = saved?.protection === 'failed' && fansReported ? null : saved?.protection;
  const key = protection || (hasReading === false ? 'noReading' : null);
  $('graphNote').hidden = !!key;
  $('notice').hidden = !key;
  setText('noticeText', key ? NOTICES[key] : '');
}

// Buttons and checkboxes follow what is saved in the main process
function showSelection(s) {
  document.querySelectorAll('[data-profile]').forEach((b) =>
    mark(b, b.dataset.profile === 'balanced' ? s.fanMode === 'auto' : s.profile === b.dataset.profile));
  mark($('btnCustom'), customCurveOn());
  $('btnCustom').classList.toggle('editing', editing === 'curve');
  mark($('btnMax'), s.fanMode === 'max');
  $('kbTimeout').checked = s.kbTimeout === true;
  $('startup').checked = s.startWithWindows;
  $('predatorButton').checked = s.predatorButton;
  $('buttonHint').classList.toggle('waiting', s.buttonNeedsRestart);
  $('buttonHint').textContent = s.buttonNeedsRestart ? 'Restart Windows to finish this change.'
    : s.predatorButton ? 'Works while PredatorLite is running.' : 'Needs a Windows restart to take effect.';
  showNotice();
}

function fillCurve() {
  const curve = editing === 'curve' ? saved.curve : saved.curveInUse;
  curveInputs.forEach((input, i) => (input.value = curve[i]));
}

function fillManual() {
  $('cpuSlider').value = saved.manual.cpu;
  $('gpuSlider').value = saved.manual.gpu;
}

// Only change the sliders when the saved value changes: an edit not applied yet stays on screen
function showState(s) {
  const before = saved;
  saved = s;
  // Changing the mode, in the window or the tray, closes what was open for editing
  const changed = before?.fanMode !== s.fanMode || before?.profile !== s.profile;
  if (changed) editing = null;
  if (changed || !curveOpen() || (editing !== 'curve' && !same(before.curveInUse, s.curveInUse))) fillCurve();
  if (changed || !manualOpen() || (editing !== 'manual' && !same(before.manual, s.manual))) fillManual();
  lockSliders();
}

// Only what is in use or open for editing can be moved
function lockSliders() {
  curveInputs.forEach((input) => (input.disabled = !curveOpen()));
  $('faders').classList.toggle('unused', !curveOpen() && saved.fanMode !== 'curve');
  [$('cpuSlider'), $('gpuSlider')].forEach((input) => (input.disabled = !manualOpen()));
  $('manualBox').classList.toggle('unused', !manualOpen());
  updateOutputs();
  showSelection(saved);
}

// Open the curve or manual speeds for editing without touching the fans, or close with null
function edit(what) {
  if (editing === what) return;
  const last = editing;
  editing = what;
  if (what === 'curve' || last === 'curve') fillCurve();
  if (what === 'manual' || last === 'manual') fillManual();
  lockSliders();
}

function fillLighting(s) {
  if (s.lighting) {
    const l = s.lighting;
    $('effect').value = l.effect;
    zoneInputs.forEach((input, i) => (input.value = l.zones[i]));
    ['color', 'brightness', 'speed', 'direction'].forEach((key) => ($(key).value = l[key]));
  }
  updateEffectFields();
}

function formatReading(value, unit) {
  return value === null || value === undefined ? TEXT.none : `${value}${unit}`;
}

function showTemperature(name, value) {
  const known = value > 0;
  $(`${name}Temp`).textContent = known ? `${value}°C` : TEXT.none;
  $(`${name}Temp`).classList.toggle('none', !known);
  $(`${name}Temp`).classList.toggle('hot', value >= HOT_TEMP);
  $(`${name}Hot`).hidden = !(value >= HOT_TEMP);
}

// The graph in words, for screen readers
function describeGraph(history) {
  const parts = ['cpu', 'gpu'].map((key) => {
    const temps = history.map((p) => p[key]).filter((t) => t > 0);
    const label = key.toUpperCase();
    return temps.length ? `${label} ${Math.min(...temps)} to ${Math.max(...temps)} °C, now ${temps.at(-1)} °C` : `${label} without readings`;
  });
  $('graph').setAttribute('aria-label', `Last 5 minutes: ${parts.join('; ')}`);
}

function drawGraph(history) {
  const canvas = $('graph');
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  const min = 30;
  const max = 100;
  const left = 80; // room for the scale numbers
  const span = 5 * 60 * 1000;
  const now = Date.now();
  const y = (temp) => height - ((Math.min(max, Math.max(min, temp)) - min) / (max - min)) * height;

  ctx.clearRect(0, 0, width, height);
  ctx.strokeStyle = color('--color-rule');
  ctx.fillStyle = color('--color-muted');
  ctx.font = '24px Segoe UI';
  ctx.lineWidth = 1;
  [50, 70, 90].forEach((temp) => {
    ctx.beginPath();
    ctx.moveTo(left, y(temp));
    ctx.lineTo(width, y(temp));
    ctx.stroke();
    ctx.fillText(`${temp}°`, 32, y(temp) + 8);
  });

  ctx.lineWidth = 4;
  ctx.lineJoin = 'round';
  // The GPU line is dashed: the lines do not depend on color alone
  [['gpu', '--color-gpu', [14, 8]], ['cpu', '--color-accent', []]].forEach(([key, token, dash]) => {
    ctx.strokeStyle = color(token);
    ctx.setLineDash(dash);
    ctx.beginPath();
    let last = 0;
    history.forEach((point) => {
      if (!(point[key] > 0)) return;
      const x = width - ((now - point.t) / span) * (width - left);
      // Break the line where there was no reading
      if (point.t - last > 12000) ctx.moveTo(x, y(point[key]));
      else ctx.lineTo(x, y(point[key]));
      last = point.t;
    });
    ctx.stroke();
  });
  ctx.setLineDash([]);
}

function renderStats({ stats, history }) {
  const data = stats || {};
  hasReading = data.cpuTemp > 0;
  showTemperature('cpu', data.cpuTemp);
  showTemperature('gpu', data.gpuTemp);
  $('sysTemp').textContent = formatReading(data.sysTemp, '°C');
  $('cpuRpm').textContent = formatReading(data.cpuRpm, ' RPM');
  $('gpuRpm').textContent = formatReading(data.gpuRpm, ' RPM');
  drawGraph(history);
  describeGraph(history);
  showNotice();
  if ($('status').dataset.kind === 'idle') showIdle();
}

function setStatus(kind, text) {
  $('status').dataset.kind = kind;
  $('status').classList.toggle('error', kind === 'error');
  setText('statusText', text);
}

function showIdle() {
  setStatus('idle', hasReading === null ? TEXT.starting : hasReading ? TEXT.ready : NOTICES.noReading);
}

// An error stays on screen until the next command; "Applied." goes away by itself
async function run(command, fans = false) {
  clearTimeout(doneTimer);
  fansReported = fans;
  setStatus('busy', TEXT.applying);
  try {
    const res = await command();
    if (!res.ok) return setStatus('error', TEXT.errorPrefix + res.error);
    fansReported = false;
    setStatus('done', TEXT.done);
    clearTimeout(doneTimer);
    doneTimer = setTimeout(showIdle, DONE_MS);
  } catch (err) {
    setStatus('error', TEXT.errorPrefix + err);
  }
}

function currentLighting() {
  return {
    effect: $('effect').value,
    zones: zoneInputs.map((i) => i.value),
    color: $('color').value,
    brightness: Number($('brightness').value),
    speed: Number($('speed').value),
    direction: Number($('direction').value)
  };
}

function openTab(button) {
  tabs.forEach((tab) => {
    const on = tab === button;
    tab.classList.toggle('active', on);
    tab.setAttribute('aria-selected', on);
    tab.tabIndex = on ? 0 : -1;
    $(`tab-${tab.dataset.tab}`).hidden = !on;
  });
}

tabs.forEach((tab, index) => {
  tab.addEventListener('click', () => openTab(tab));
  tab.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    const next = tabs[(index + step + tabs.length) % tabs.length];
    openTab(next);
    next.focus();
  });
});

// Ctrl+1 to 3 open a tab; Alt+1 to 5 choose the fan mode
const modeButtons = [...document.querySelectorAll('[data-profile]'), $('btnCustom'), $('btnMax')];
document.addEventListener('keydown', (e) => {
  if (e.repeat || e.shiftKey || e.ctrlKey === e.altKey || !/^Digit[1-5]$/.test(e.code)) return;
  const target = (e.ctrlKey ? tabs : modeButtons)[Number(e.code.at(-1)) - 1];
  if (!target) return;
  e.preventDefault();
  target.click();
});

const runFans = (command) => run(command, true);

// Clicking the mode in use again also closes the edit
document.querySelectorAll('[data-profile]').forEach((button) =>
  button.addEventListener('click', () => {
    edit(null);
    return runFans(() => api.setProfile(button.dataset.profile));
  }));
$('btnCustom').addEventListener('click', () => edit(customCurveOn() ? null : 'curve'));

// Esc drops an edit that is not in use yet
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !editing || $('tab-fans').hidden) return;
  const button = $(editing === 'curve' ? 'btnCustom' : 'btnManual');
  edit(null);
  button.focus();
});

document.querySelectorAll('input[type="range"]').forEach((i) => i.addEventListener('input', updateOutputs));
$('effect').addEventListener('change', () => { updateEffectFields(); updateActions(); });
[...zoneInputs, $('color'), $('direction')].forEach((i) => i.addEventListener('input', updateActions));
$('btnMax').addEventListener('click', () => {
  edit(null);
  return runFans(() => api.setFan({ mode: 'max' }));
});
// The second click of a double click must not activate what the first one only opened
$('btnManual').addEventListener('click', (e) => {
  if (e.detail > 1) return;
  if (!manualOpen()) return edit('manual');
  if (editing === 'curve') edit(null);
  return runFans(() => api.setFan({ mode: 'manual', ...manualValues() }));
});
$('btnCurve').addEventListener('click', () => runFans(() => api.setFan({ mode: 'curve', curve: faderValues() })));
// The curve points never decrease
curveInputs.forEach((input, index) => input.addEventListener('input', () => {
  curveInputs.forEach((other, i) => {
    if ((i < index && +other.value > +input.value) || (i > index && +other.value < +input.value)) {
      other.value = input.value;
    }
  });
  updateOutputs();
}));
$('btnSync').addEventListener('click', () => {
  zoneInputs.forEach((i) => (i.value = zoneInputs[0].value));
  updateActions();
});
$('btnRgb').addEventListener('click', () => run(() => api.setLighting(currentLighting())));
$('kbTimeout').addEventListener('change', (e) => run(() => api.setKbTimeout(e.target.checked)));
$('startup').addEventListener('change', (e) => run(() => api.setStartup(e.target.checked)));
$('predatorButton').addEventListener('change', (e) => run(() => api.setButton(e.target.checked)));

api.onStats(renderStats);
api.onState(showState);

(async () => {
  const { settings, history } = await api.getState();
  fillLighting(settings);
  showState(settings);
  drawGraph(history);
  describeGraph(history);
  if (hasReading === null) showIdle();
})();
