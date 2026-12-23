const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const INSTALLED = 'C:\\Program Files\\PredatorLite\\PredatorLite.exe';

// Carrega o main.js com um Electron falso: nao abre janela nem mexe no hardware
function load({ exe = INSTALLED, saved = '{}' } = {}) {
  const paths = {};
  const app = {
    isPackaged: true, requestSingleInstanceLock: () => false, quit() {},
    getPath: () => 'C:\\fake', setPath: (key, value) => { paths[key] = value; }
  };
  const fakeFs = { mkdirSync() {}, readFileSync: () => saved, writeFileSync() {} };
  const fakes = { electron: { app }, fs: fakeFs, child_process: { execFile() { throw new Error('PowerShell called'); } } };
  const source = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
  const main = new Function('require', 'process', '__dirname',
    `${source}\nreturn { setStartup, loadSettings, getSettings: () => settings };`
  )((name) => fakes[name] || require(name), { execPath: exe, argv: [], env: {} }, root);
  return { ...main, paths };
}

test('installed app keeps its data in an administrator-only folder', () => {
  assert.equal(load().paths.userData, 'C:\\Program Files\\PredatorLite Data');
});

test('start with Windows is refused outside Program Files', async () => {
  for (const exe of ['C:\\Users\\x\\Downloads\\PredatorLite.exe', 'C:\\Program Files Evil\\PredatorLite.exe']) {
    const main = load({ exe });
    assert.equal(main.paths.userData, undefined);
    await assert.rejects(main.setStartup(true), (err) => /Program Files/.test(err));
  }
});

test('settings drop unknown keys and invalid values', () => {
  const main = load({ saved: JSON.stringify({ evil: 1, profile: 'x', kbTimeout: 'y', startWithWindows: 'z', fanMode: 'max' }) });
  main.loadSettings();
  const settings = main.getSettings();
  assert.equal('evil' in settings, false);
  assert.equal(settings.profile, 'custom');
  assert.equal(settings.kbTimeout, null);
  assert.equal(settings.startWithWindows, false);
  assert.equal(settings.fanMode, 'max');
});
