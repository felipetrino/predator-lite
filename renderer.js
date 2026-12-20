const translations = {
  'pt-BR': {
    modeTitle: 'Modo das Ventoinhas',
    autoBtn: 'Auto',
    maxBtn: 'Max (Turbo)',
    manualTitle: 'Controle Manual',
    cpuFan: 'Ventoinha CPU',
    gpuFan: 'Ventoinha GPU',
    applyManual: 'Aplicar Manual',
    ready: 'Pronto (WMI Direto)',
    applying: 'Aplicando...',
    successAuto: 'Modo AUTO ativado.',
    successMax: 'Modo MAX (Turbo) ativado.',
    successManual: 'Velocidade manual aplicada.',
    errorPrefix: 'Erro (rode como Admin): '
  },
  'en-US': {
    modeTitle: 'Fan Mode',
    autoBtn: 'Auto',
    maxBtn: 'Max (Turbo)',
    manualTitle: 'Manual Control',
    cpuFan: 'CPU Fan',
    gpuFan: 'GPU Fan',
    applyManual: 'Apply Manual',
    ready: 'Ready (Direct WMI)',
    applying: 'Applying...',
    successAuto: 'AUTO mode enabled.',
    successMax: 'MAX (Turbo) mode enabled.',
    successManual: 'Manual fan speed applied.',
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

applyLanguage(currentLang);
