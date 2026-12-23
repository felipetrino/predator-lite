const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const INSTALLED = 'C:\\Program Files\\PredatorLite\\PredatorLite.exe';

// Loads main.js with a fake Electron: opens no window and does not touch the hardware
function load({ exe = INSTALLED, saved = '{}', execFile = () => { throw new Error('PowerShell called'); }, globalShortcut } = {}) {
  const paths = {};
  const app = {
    isPackaged: true, requestSingleInstanceLock: () => false, quit() {},
    getPath: () => 'C:\\fake', setPath: (key, value) => { paths[key] = value; }
  };
  const fakeFs = { mkdirSync() {}, readFileSync: () => saved, writeFileSync() {} };
  const fakes = { electron: { app, globalShortcut }, fs: fakeFs, child_process: { execFile } };
  const source = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
  const main = new Function('require', 'process', '__dirname', 'setTimeout',
    `${source}\nreturn { setStartup, loadSettings, poll, setFan, setProfile, remapButton, setButton, snapshot, readStats, getSettings: () => settings };`
  )((name) => fakes[name] || require(name), { execPath: exe, argv: [], env: {} }, root, () => {});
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
  const main = load({ saved: JSON.stringify({ evil: 1, profile: 'x', kbTimeout: 'y', startWithWindows: 'z', predatorButton: 1, fanMode: 'max' }) });
  main.loadSettings();
  const settings = main.getSettings();
  assert.equal('evil' in settings, false);
  assert.equal(settings.profile, 'custom');
  assert.equal(settings.kbTimeout, null);
  assert.equal(settings.startWithWindows, false);
  assert.equal(settings.predatorButton, false);
  assert.equal(settings.fanMode, 'max');
});

// Fake fans: poll() reads the chosen temperature and returns the commands that were sent
function fans(saved) {
  let temp = null;
  let sent = [];
  let broken = false;
  const execFile = (file, args, options, done) => {
    const script = Buffer.from(args.at(-1), 'base64').toString('utf16le');
    const mode = script.match(/SetGamingFanBehavior.*?\[uint64\](\d+)/);
    if (mode && broken) {
      if (broken !== true) broken -= 1; // a number = how many commands fail
      return done(new Error('denied'), '', 'denied');
    }
    if (mode) {
      const speeds = [...script.matchAll(/SetGamingFanSpeed.*?\[uint64\](\d+)/g)].map((m) => m[1] >> 8);
      sent.push({ 0x410009: 'auto', 0x820009: 'max', 0xC30009: speeds.join('/') }[mode[1]]);
    }
    done(null, JSON.stringify({ cpuTemp: temp, gpuTemp: temp }), '');
  };
  const main = load({ saved: JSON.stringify(saved), execFile });
  main.loadSettings();
  const at = async (value, action = main.poll) => {
    temp = value;
    sent = [];
    await action();
    return sent.join(' ');
  };
  return { ...main, at, breakFans: (value) => { broken = value; }, sent: () => sent.join(' ') };
}

test('fan curve follows the temperature, protects at 90 and falls back to Auto', async () => {
  const { at } = fans({ fanMode: 'curve', profile: 'custom', curve: [30, 40, 60, 80] });
  assert.equal(await at(50), '30/30');
  assert.equal(await at(65), '50/50');
  assert.equal(await at(64), '', 'small drops do not change the speed');
  assert.equal(await at(89), '100/100');
  assert.equal(await at(90), 'max');
  assert.equal(await at(86), '', 'stays in Max above 85');
  assert.equal(await at(85), '100/100');
  assert.equal(await at(null), 'auto');
  assert.equal(await at(null), '');
  assert.equal(await at(50), '30/30');
});

test('manual mode also protects at 90 with the window hidden', async () => {
  const { at, setFan } = fans({ fanMode: 'manual', profile: 'custom', manual: { cpu: 30, gpu: 40 } });
  assert.equal(await at(60), '30/40');
  assert.equal(await at(89), '');
  assert.equal(await at(97), 'max');
  assert.equal(await at(86), '');
  assert.equal(await at(80), '30/40');
  assert.equal(await at(null), 'auto');
  assert.equal(await at(80), '30/40');
  assert.equal(await at(97, () => setFan({ mode: 'manual', cpu: 30, gpu: 30 })), 'max');
});

test('profiles use their own curve and keep the custom one', async () => {
  const own = [35, 55, 75, 95];
  const { at, setProfile, setFan, getSettings } = fans({ fanMode: 'curve', profile: 'custom', curve: own });
  assert.equal(await at(70, () => setProfile('silent')), '45/45');
  assert.deepEqual(getSettings().curve, own);
  assert.equal(await at(70, () => setProfile('game')), '80/80');
  assert.equal(await at(70, () => setFan({ mode: 'curve', curve: own })), '75/75');
});

const HEADER = [0, 0, 0, 0, 0, 0, 0, 0];
const BUTTON = [0x76, 0, 0x75, 0xE0];
const CAPS_TO_CTRL = [0x1D, 0, 0x3A, 0];
const END = [0, 0, 0, 0];

test('button remap keeps the other keys the user changed', () => {
  const { remapButton } = load();
  const alone = [...HEADER, 2, 0, 0, 0, ...BUTTON, ...END];
  const both = [...HEADER, 3, 0, 0, 0, ...CAPS_TO_CTRL, ...BUTTON, ...END];
  const other = [...HEADER, 2, 0, 0, 0, ...CAPS_TO_CTRL, ...END];
  assert.deepEqual(remapButton([], true), alone);
  assert.deepEqual(remapButton(alone, true), alone);
  assert.deepEqual(remapButton(alone, false), []);
  assert.deepEqual(remapButton([], false), []);
  assert.deepEqual(remapButton(other, true), both);
  assert.deepEqual(remapButton(both, false), other);
  // Another program already uses the button: turning on replaces it, turning off leaves it alone
  const foreign = [...HEADER, 2, 0, 0, 0, 0x64, 0, 0x75, 0xE0, ...END];
  assert.deepEqual(remapButton(foreign, true), alone);
  assert.deepEqual(remapButton(foreign, false), foreign);
  assert.throws(() => remapButton([1, 2, 3], true));
  assert.throws(() => remapButton([...HEADER, 9, 0, 0, 0, ...END], true));
});

test('button option is only saved when Windows accepts it', async () => {
  let fail = false;
  const keys = new Set();
  const globalShortcut = { register: (key) => !!keys.add(key), unregister: (key) => keys.delete(key), isRegistered: (key) => keys.has(key) };
  const execFile = (file, args, options, done) => (fail ? done(new Error('denied'), '', 'denied') : done(null, '', ''));
  const { setButton, getSettings } = load({ execFile, globalShortcut });
  fail = true;
  await assert.rejects(setButton(true), (err) => /denied/.test(err));
  assert.equal(getSettings().predatorButton, false);
  assert.equal(keys.size, 0);
  fail = false;
  await setButton(true);
  assert.equal(getSettings().predatorButton, true);
  assert.deepEqual([...keys], ['F24']);
  await setButton(false);
  assert.equal(getSettings().predatorButton, false);
  assert.equal(keys.size, 0);
});

test('the window is told when the protection takes over the fans', async () => {
  const { at, setFan, setProfile, snapshot, breakFans } = fans({ fanMode: 'curve', profile: 'custom', curve: [30, 40, 60, 80] });
  const after = async (...args) => { await at(...args); return snapshot().protection; };
  assert.equal(await after(60), null);
  assert.equal(await after(90), 'hot');
  assert.equal(await after(86), 'hot');
  assert.equal(await after(85), null);
  assert.equal(await after(null), 'noSensor');
  assert.equal(await after(60), null);
  breakFans(true);
  assert.equal(await after(95), 'failed');
  breakFans(false);
  assert.equal(await after(95), 'hot');
  assert.equal(await after(95, () => setFan({ mode: 'auto' })), null);
  breakFans(true);
  await assert.rejects(at(60, () => setFan({ mode: 'max' })));
  assert.equal(await after(60), 'failed', 'a refused mode stays visible');
  breakFans(false);
  assert.equal(await after(60, () => setProfile('silent')), null);
});

test('the window receives the curve that is really in use', async () => {
  const own = [35, 55, 75, 95];
  const { at, setProfile, snapshot } = fans({ fanMode: 'curve', profile: 'custom', curve: own });
  assert.deepEqual(snapshot().curveInUse, own);
  await at(60, () => setProfile('game'));
  assert.deepEqual(snapshot().curveInUse, [45, 60, 80, 100]);
  assert.deepEqual(snapshot().curve, own);
  await at(60, () => setProfile('balanced'));
  assert.deepEqual(snapshot().curveInUse, own);
});

test('button option asks for a restart until Windows restarts', async () => {
  const globalShortcut = { register: () => true, unregister() {}, isRegistered: () => false };
  const execFile = (file, args, options, done) => done(null, '', '');
  const main = load({ execFile, globalShortcut });
  assert.equal(main.snapshot().buttonNeedsRestart, false);
  await main.setButton(true);
  assert.equal(main.snapshot().buttonNeedsRestart, true);
  await main.setButton(false);
  assert.equal(main.snapshot().buttonNeedsRestart, false, 'undone before the restart');
  const beforeBoot = Date.now() - (require('os').uptime() + 60) * 1000;
  const restarted = load({ saved: JSON.stringify({ predatorButton: true, buttonChangedAt: beforeBoot }) });
  restarted.loadSettings();
  assert.equal(restarted.snapshot().buttonNeedsRestart, false);
});

test('access denied asks for administrator instead of another try', async () => {
  const failing = (code, stderr = 'raw text') => load({ execFile: (file, args, options, done) => done(Object.assign(new Error('x'), { code }), '', stderr) });
  await assert.rejects(failing(5).readStats(), (err) => /as administrator/.test(err) && !/Try again/.test(err));
  await assert.rejects(failing(1).readStats(), (err) => /^Windows could not.*Try again.*Details: raw text$/.test(err));
  await assert.rejects(failing(1, '').readStats(), (err) => /Try again/.test(err) && !/Details|x$/.test(err));
});

test('a refused mode goes back to the one that was in use', async () => {
  const own = [35, 55, 75, 95];
  const { at, setFan, setProfile, snapshot, breakFans, sent } = fans({ fanMode: 'curve', profile: 'custom', curve: own });
  await at(60);
  breakFans(1);
  await assert.rejects(at(60, () => setFan({ mode: 'max' })), (err) => /denied/.test(err));
  assert.equal(sent(), '55/55', 'the curve is sent again');
  assert.equal(snapshot().fanMode, 'curve');
  assert.equal(snapshot().protection, null);
  breakFans(1);
  await assert.rejects(at(60, () => setFan({ mode: 'curve', curve: [30, 30, 30, 30] })));
  assert.deepEqual(snapshot().curve, own);
  breakFans(1);
  await assert.rejects(at(60, () => setFan({ mode: 'manual', cpu: 90, gpu: 90 })));
  assert.deepEqual(snapshot().manual, { cpu: 50, gpu: 50 });
  breakFans(true);
  await assert.rejects(at(60, () => setProfile('game')));
  assert.equal(snapshot().profile, 'custom');
  assert.equal(snapshot().protection, 'failed', 'neither command worked');
});

test('a refused mode does not undo a newer choice', async () => {
  const { at, setFan, snapshot, breakFans } = fans({ fanMode: 'auto', profile: 'balanced' });
  breakFans(1);
  await at(60, async () => {
    const first = setFan({ mode: 'max' });
    const second = setFan({ mode: 'manual', cpu: 60, gpu: 60 });
    await assert.rejects(first);
    await second;
  });
  assert.equal(snapshot().fanMode, 'manual');
  assert.equal(snapshot().protection, null);
});
