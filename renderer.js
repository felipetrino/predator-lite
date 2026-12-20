const translations = {
  'pt-BR': {
    monitorTitle: 'Monitoramento',
    sysLabel: 'Sistema',
    modeTitle: 'Modo das Ventoinhas',
    autoBtn: 'Auto',
    maxBtn: 'Max (Turbo)',
    manualTitle: 'Controle Manual',
    cpuFan: 'Ventoinha CPU',
    gpuFan: 'Ventoinha GPU',
    applyManual: 'Aplicar Manual',
    rgbTitle: 'Teclado RGB (4 Zonas)',
    zone1: 'Zona 1',
    zone2: 'Zona 2',
    zone3: 'Zona 3',
    zone4: 'Zona 4',
    syncRgb: 'Igualar Cores',
    applyRgb: 'Aplicar RGB',
    ready: 'Pronto (WMI Direto)',
    applying: 'Aplicando...',
    successAuto: 'Modo AUTO ativado.',
    successMax: 'Modo MAX (Turbo) ativado.',
    successManual: 'Velocidade manual aplicada.',
    successRgb: 'Cores do teclado aplicadas.',
    errorPrefix: 'Erro (rode como Admin): '
  },
  'en-US': {
    monitorTitle: 'Monitoring',
    sysLabel: 'System',
    modeTitle: 'Fan Mode',
    autoBtn: 'Auto',
    maxBtn: 'Max (Turbo)',
    manualTitle: 'Manual Control',
    cpuFan: 'CPU Fan',
    gpuFan: 'GPU Fan',
    applyManual: 'Apply Manual',
    rgbTitle: 'RGB Keyboard (4 Zones)',
    zone1: 'Zone 1',
    zone2: 'Zone 2',
    zone3: 'Zone 3',
    zone4: 'Zone 4',
    syncRgb: 'Sync Colors',
    applyRgb: 'Apply RGB',
    ready: 'Ready (Direct WMI)',
    applying: 'Applying...',
    successAuto: 'AUTO mode enabled.',
    successMax: 'MAX (Turbo) mode enabled.',
    successManual: 'Manual fan speed applied.',
    successRgb: 'Keyboard RGB applied.',
    errorPrefix: 'Error (run as Admin): '
  }
};

let currentLang = localStorage.getItem('lang') || 'pt-BR';

const langSelect = document.getElementById('langSelect');
const btnAuto = document.getElementById('btnAuto');
const btnMax = document.getElementById('btnMax');
const btnApplyManual = document.getElementById('btnApplyManual');
const cpuSlider = document.getElementById('cpuSlider');
const gpuSlider = document.getElementById('gpuSlider');
const cpuVal = document.getElementById('cpuVal');
const gpuVal = document.getElementById('gpuVal');
const statusEl = document.getElementById('status');

const cpuTempEl = document.getElementById('cpuTemp');
const gpuTempEl = document.getElementById('gpuTemp');
const sysTempEl = document.getElementById('sysTemp');
const cpuRpmEl = document.getElementById('cpuRpm');
const gpuRpmEl = document.getElementById('gpuRpm');

const zoneInputs = [
  document.getElementById('zone1'),
  document.getElementById('zone2'),
  document.getElementById('zone3'),
  document.getElementById('zone4')
];
const btnSyncRgb = document.getElementById('btnSyncRgb');
const btnApplyRgb = document.getElementById('btnApplyRgb');

function applyLanguage(lang) {
  currentLang = lang;
  localStorage.setItem('lang', lang);
  langSelect.value = lang;
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (translations[lang][key]) el.textContent = translations[lang][key];
  });
}

function setActiveButton(activeBtn) {
  [btnAuto, btnMax, btnApplyManual].forEach((b) => b.classList.remove('active'));
  if (activeBtn) activeBtn.classList.add('active');
}

async function updateStats() {
  if (document.hidden) return;
  const res = await window.predatorAPI.getStats();
  if (res.ok && res.data) {
    cpuTempEl.textContent = `${res.data.cpuTemp}°C`;
    gpuTempEl.textContent = `${res.data.gpuTemp}°C`;
    sysTempEl.textContent = `${res.data.sysTemp}°C`;
    cpuRpmEl.textContent = `${res.data.cpuRpm} RPM`;
    gpuRpmEl.textContent = `${res.data.gpuRpm} RPM`;
  }
}

langSelect.addEventListener('change', (e) => applyLanguage(e.target.value));
cpuSlider.addEventListener('input', () => (cpuVal.textContent = `${cpuSlider.value}%`));
gpuSlider.addEventListener('input', () => (gpuVal.textContent = `${gpuSlider.value}%`));

btnAuto.addEventListener('click', async () => {
  statusEl.textContent = translations[currentLang].applying;
  const res = await window.predatorAPI.setFanMode(1);
  if (res.ok) {
    setActiveButton(btnAuto);
    statusEl.textContent = translations[currentLang].successAuto;
  } else {
    statusEl.textContent = translations[currentLang].errorPrefix + res.error;
  }
});

btnMax.addEventListener('click', async () => {
  statusEl.textContent = translations[currentLang].applying;
  const res = await window.predatorAPI.setFanMode(2);
  if (res.ok) {
    setActiveButton(btnMax);
    statusEl.textContent = translations[currentLang].successMax;
  } else {
    statusEl.textContent = translations[currentLang].errorPrefix + res.error;
  }
});

btnApplyManual.addEventListener('click', async () => {
  statusEl.textContent = translations[currentLang].applying;
  const res = await window.predatorAPI.setFanSpeed(
    parseInt(cpuSlider.value, 10),
    parseInt(gpuSlider.value, 10)
  );
  if (res.ok) {
    setActiveButton(btnApplyManual);
    statusEl.textContent = translations[currentLang].successManual;
  } else {
    statusEl.textContent = translations[currentLang].errorPrefix + res.error;
  }
});

btnSyncRgb.addEventListener('click', () => {
  const baseColor = zoneInputs[0].value;
  zoneInputs.forEach((input) => (input.value = baseColor));
});

btnApplyRgb.addEventListener('click', async () => {
  statusEl.textContent = translations[currentLang].applying;
  const colors = zoneInputs.map((i) => i.value);
  localStorage.setItem('rgbZones', JSON.stringify(colors));
  const res = await window.predatorAPI.setRgb(colors);
  if (res.ok) {
    statusEl.textContent = translations[currentLang].successRgb;
  } else {
    statusEl.textContent = translations[currentLang].errorPrefix + res.error;
  }
});

// Restaura cores salvas
const savedRgb = localStorage.getItem('rgbZones');
if (savedRgb) {
  try {
    JSON.parse(savedRgb).forEach((hex, idx) => {
      if (zoneInputs[idx]) zoneInputs[idx].value = hex;
    });
  } catch {}
}

applyLanguage(currentLang);
updateStats();
setInterval(updateStats, 3000);