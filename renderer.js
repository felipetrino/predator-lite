const TEXT = {
  applying: 'Applying...',
  done: 'Applied.',
  notAvailable: 'N/A',
  errorPrefix: 'Error: '
};

const $ = (id) => document.getElementById(id);
const api = window.predatorAPI;
const zoneInputs = ['zone1', 'zone2', 'zone3', 'zone4'].map($);
const color = (name) => getComputedStyle(document.documentElement).getPropertyValue(name);
const curveInputs = ['curve0', 'curve1', 'curve2', 'curve3'].map($);

function mark(button, on) {
  button.classList.toggle('active', on);
  button.setAttribute('aria-pressed', on);
}

function updateOutputs() {
  document.querySelectorAll('output[for]').forEach((out) => {
    const id = out.getAttribute('for');
    const { value, min, max } = $(id);
    out.textContent = id === 'speed' ? value : `${value}%`;
    $(id).style.setProperty('--fill', `${((value - min) / (max - min)) * 100}%`);
  });
}

function updateEffectFields() {
  const effect = $('effect').value;
  $('zonesBox').hidden = effect !== 'static';
  $('colorBox').hidden = !['breath', 'shifting', 'zoom'].includes(effect);
  $('motionBox').hidden = effect === 'static';
  $('directionBox').hidden = !['wave', 'shifting'].includes(effect);
}

// Botoes e caixas acompanham o que esta salvo no processo principal
function showSelection(s) {
  document.querySelectorAll('[data-profile]').forEach((b) =>
    mark(b, b.dataset.profile === s.profile));
  mark($('btnAuto'), s.fanMode === 'auto');
  mark($('btnMax'), s.fanMode === 'max');
  mark($('btnManual'), s.fanMode === 'manual');
  // Os controles mostram a curva personalizada, nao a do perfil
  mark($('btnCurve'), s.fanMode === 'curve' && s.profile === 'custom');
  $('kbTimeout').checked = s.kbTimeout === true;
  $('startup').checked = s.startWithWindows;
  $('predatorButton').checked = s.predatorButton;
}

function fillControls(s) {
  $('cpuSlider').value = s.manual.cpu;
  $('gpuSlider').value = s.manual.gpu;
  curveInputs.forEach((input, i) => (input.value = s.curve[i]));
  if (s.lighting) {
    const l = s.lighting;
    $('effect').value = l.effect;
    zoneInputs.forEach((input, i) => (input.value = l.zones[i]));
    ['color', 'brightness', 'speed', 'direction'].forEach((key) => ($(key).value = l[key]));
  }
  updateOutputs();
  updateEffectFields();
}

function formatReading(value, unit) {
  return value === null || value === undefined ? TEXT.notAvailable : `${value}${unit}`;
}

function drawGraph(history) {
  const canvas = $('graph');
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  const min = 30;
  const max = 100;
  const left = 80; // espaco para os numeros da escala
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
  [['gpu', '--color-gpu'], ['cpu', '--color-accent']].forEach(([key, token]) => {
    ctx.strokeStyle = color(token);
    ctx.beginPath();
    let last = 0;
    history.forEach((point) => {
      if (!(point[key] > 0)) return;
      const x = width - ((now - point.t) / span) * (width - left);
      // Interrompe a linha onde nao houve leitura
      if (point.t - last > 12000) ctx.moveTo(x, y(point[key]));
      else ctx.lineTo(x, y(point[key]));
      last = point.t;
    });
    ctx.stroke();
  });
}

function renderStats({ stats, history }) {
  const data = stats || {};
  $('cpuTemp').textContent = formatReading(data.cpuTemp, '°C');
  $('gpuTemp').textContent = formatReading(data.gpuTemp, '°C');
  $('sysTemp').textContent = formatReading(data.sysTemp, '°C');
  $('cpuRpm').textContent = formatReading(data.cpuRpm, ' RPM');
  $('gpuRpm').textContent = formatReading(data.gpuRpm, ' RPM');
  drawGraph(history);
}

async function run(command) {
  $('status').textContent = TEXT.applying;
  try {
    const res = await command();
    $('status').textContent = res.ok ? TEXT.done : TEXT.errorPrefix + res.error;
  } catch (err) {
    $('status').textContent = TEXT.errorPrefix + err;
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

document.querySelectorAll('[data-tab]').forEach((button) =>
  button.addEventListener('click', () => {
    document.querySelectorAll('[data-tab]').forEach((b) => mark(b, b === button));
    ['fans', 'keyboard', 'system'].forEach((name) =>
      ($(`tab-${name}`).hidden = name !== button.dataset.tab));
  }));

document.querySelectorAll('[data-profile]').forEach((button) =>
  button.addEventListener('click', () => run(() => api.setProfile(button.dataset.profile))));

document.querySelectorAll('input[type="range"]').forEach((i) => i.addEventListener('input', updateOutputs));
$('effect').addEventListener('change', updateEffectFields);
$('btnAuto').addEventListener('click', () => run(() => api.setFan({ mode: 'auto' })));
$('btnMax').addEventListener('click', () => run(() => api.setFan({ mode: 'max' })));
$('btnManual').addEventListener('click', () => run(() => api.setFan({
  mode: 'manual', cpu: Number($('cpuSlider').value), gpu: Number($('gpuSlider').value)
})));
$('btnCurve').addEventListener('click', () => run(() => api.setFan({
  mode: 'curve', curve: curveInputs.map((i) => Number(i.value))
})));
// Os pontos da curva nunca diminuem
curveInputs.forEach((input, index) => input.addEventListener('input', () => {
  curveInputs.forEach((other, i) => {
    if ((i < index && +other.value > +input.value) || (i > index && +other.value < +input.value)) {
      other.value = input.value;
    }
  });
  updateOutputs();
}));
$('btnSync').addEventListener('click', () => zoneInputs.forEach((i) => (i.value = zoneInputs[0].value)));
$('btnRgb').addEventListener('click', () => run(() => api.setLighting(currentLighting())));
$('kbTimeout').addEventListener('change', (e) => run(() => api.setKbTimeout(e.target.checked)));
$('startup').addEventListener('change', (e) => run(() => api.setStartup(e.target.checked)));
$('predatorButton').addEventListener('change', (e) => run(() => api.setButton(e.target.checked)));

api.onStats(renderStats);
api.onState(showSelection);

(async () => {
  const { settings, history } = await api.getState();
  fillControls(settings);
  showSelection(settings);
  drawGraph(history);
})();
