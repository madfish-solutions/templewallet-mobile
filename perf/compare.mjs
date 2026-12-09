// Build two git versions, warm the API cache, and measure the same watch-only wallet.
//   node perf/compare.mjs --platform android base=$(git merge-base HEAD origin/development) mine=.
//   node perf/compare.mjs --platform ios --profile etherlink base=... mine=.
//   node perf/compare.mjs --platform ios --flow tokens --iterations 5 base=... mine=.
//
// Start the proxy first. TW_API_CACHE is read from .env.perf:
//   TW_API_CACHE_FILL=1 mitmdump -s api-cache.py
import { validateAddress, ValidationResult } from '@taquito/utils';
import { isAddress } from 'viem';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import dotenv from 'dotenv';

import { countFreezes } from './freezes.mjs';
import { writeReport } from './results.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(root, '.env.perf') });

// A name copied from a shell or an editor can carry a BOM, a trailing space, or a
// carriage return. It still shows up when the environment is printed, and
// process.env.MYAPP_UPLOAD_STORE_PASSWORD stays empty.
const canonicalizeEnv = () => {
  for (const [key, value] of Object.entries(process.env)) {
    if (typeof value !== 'string') continue;
    const canonical = key.replace(/^\uFEFF/, '').replace(/[\u200B\u200C\u200D\r\n]/g, '').trim();
    if (!canonical || canonical === key) continue;
    if (process.env[canonical] === undefined) process.env[canonical] = value;
    delete process.env[key];
  }
  for (const name of [
    'MYAPP_UPLOAD_STORE_PASSWORD',
    'MYAPP_UPLOAD_KEY_PASSWORD',
    'DEFAULT_HD_ACCOUNT_SEED_PHRASE',
    'DEFAULT_PASSWORD'
  ]) {
    const value = process.env[name];
    if (typeof value === 'string') process.env[name] = value.replace(/\r$/, '').trim();
  }
};

canonicalizeEnv();

if (!process.env.DEFAULT_HD_ACCOUNT_SEED_PHRASE || !process.env.DEFAULT_PASSWORD) {
  process.stderr.write('Set DEFAULT_HD_ACCOUNT_SEED_PHRASE and DEFAULT_PASSWORD in .env.perf.\n');
  process.exit(1);
}

const PROFILES = {
  tezos: { name: 'whale-tezos', address: 'tz2RDjqC2bpUPvy43C7DNFNUuV6Ma5R9fcab' },
  etherlink: { name: 'whale-etherlink', address: '0xb4a28bec10175315bafce05c5d474cee14e18971' }
};

const APP_IDS = {
  android: 'com.templewallet',
  ios: 'com.madfish.temple-wallet'
};

const NFT_STRESS_ACCOUNTS = [
  ['nft-1', 'tz1QbXcDvKDY2UHi8j2RsnvYNZVCkH5e1m2K'],
  ['nft-2', 'tz1edjzLnsZqBamgS2Yf7CrJgyreJZEAPWdG'],
  ['nft-3', 'tz1ZfrBRYW5ELJxdi5aPxbouzDJpkug2arNw'],
  ['nft-4', 'tz1VsPdjLTp58SSbKSMBnoNZLuSVNVP6yars']
];

const FLOW_DEPS = {
  unlock: [],
  tokens: [],
  nfts: [],
  send: [],
  activity: [],
  assets: [],
  collectible: [],
  buy: [],
  network: ['tokens', 'nfts'],
  jank: [],
  'nfts-stress': []
};
const PROBE_ORDER = ['unlock', 'tokens', 'nfts', 'network', 'send', 'activity', 'assets', 'collectible', 'buy', 'jank'];

// These Instruments templates record once for the whole version, into one .trace.
// Allocations injects into the app, and a second attach on that same process freezes it.
// Add a template name here to record it the same way.
const SESSION_TRACE_TEMPLATES = ['Allocations', 'Activity Monitor'];

const usage = () => {
  process.stderr.write(
    'Usage: node perf/compare.mjs --platform android|ios [--profile tezos|etherlink] [--account address] [--unlocks 5] [--flow unlock|tokens|nfts|send|activity|assets|collectible|buy|network|jank|nfts-stress] [--iterations N] [--no-warmup] [--out dir] name=ref ...\n'
  );
  process.exit(1);
};

const args = process.argv.slice(2);
let platform;
let profileName = 'tezos';
let unlocks = 5;
let whaleAccount;
let flowName;
let iterations;
let warmup = true;
let outDir;
const versions = [];

for (let index = 0; index < args.length; index += 1) {
  const arg = args[index];
  if (arg === '--platform') platform = args[++index];
  else if (arg === '--profile') profileName = args[++index];
  else if (arg === '--account') whaleAccount = args[++index];
  else if (arg === '--unlocks') unlocks = Number(args[++index]);
  else if (arg === '--flow') flowName = args[++index];
  else if (arg === '--iterations') iterations = Number(args[++index]);
  else if (arg === '--no-warmup') warmup = false;
  else if (arg === '--out') outDir = args[++index];
  else if (arg.includes('=')) {
    const eq = arg.indexOf('=');
    versions.push({ name: arg.slice(0, eq), source: arg.slice(eq + 1) });
  } else usage();
}

if (
  !APP_IDS[platform] ||
  (
    !PROFILES[profileName] &&
    (!whaleAccount || (validateAddress(whaleAccount) !== ValidationResult.VALID && !isAddress(whaleAccount)))
  ) ||
  !Number.isInteger(unlocks) ||
  unlocks < 1 ||
  (flowName && !FLOW_DEPS[flowName]) ||
  (iterations !== undefined && (!flowName || !Number.isInteger(iterations) || iterations < 1)) ||
  !versions.length
)
  usage();

const repeatCount = probe => {
  if (flowName && probe !== flowName) return 1;
  if (probe === flowName && iterations) return iterations;
  return probe === 'unlock' ? unlocks : 1;
};
const activeProbes = !flowName
  ? PROBE_ORDER
  : PROBE_ORDER.includes(flowName)
    ? PROBE_ORDER.filter(probe => probe === flowName || FLOW_DEPS[flowName].includes(probe))
    : [flowName];

const profile = whaleAccount ? { name: 'custom', address: whaleAccount } : PROFILES[profileName];
// The same visible NFT cell is opened on every version. 0–2 stays inside the first grid rows.
const nftIndex = Math.floor(Math.random() * 3);
const appId = APP_IDS[platform];
let maestroDevice = '';
const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
const dir = path.resolve(outDir ?? path.join(root, 'perf', 'out', `cmp-${stamp}`));
const cacheDir = path.resolve(process.env.TW_API_CACHE ?? path.join(dir, 'api-cache'));
const buildCacheRoot = path.join(root, 'perf', 'out', 'builds');

const run = (command, commandArgs, { cwd = root, env = process.env, log, quiet = false, timeoutMs } = {}) =>
  new Promise(resolve => {
    const child = spawn(command, commandArgs, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let settled = false;
    const started = Date.now();
    const finish = status => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (log) fs.appendFileSync(log, out);
      resolve({ ms: Date.now() - started, status, out });
    };
    const timer = timeoutMs
      ? setTimeout(() => {
          child.kill('SIGKILL');
        }, timeoutMs)
      : null;
    const collect = chunk => {
      const text = chunk.toString();
      out += text;
      if (!quiet) process.stdout.write(text);
    };
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);
    child.on('error', () => finish(1));
    child.on('close', code => finish(code ?? 1));
  });

const resultLine = (log, payload) => {
  fs.appendFileSync(log, `RESULT ${JSON.stringify(payload)}\n`);
};

const deviceEnv = () => (maestroDevice ? { MAESTRO_DEVICE: maestroDevice, HERMES_DEVICE: maestroDevice } : {});

const measureEnv = () => {
  const env = {
    ...process.env,
    ...deviceEnv(),
    APP_ID: appId,
    HERMES_PROFILE: '1',
    WHALE_NAME: profile.name,
    WHALE_ADDRESS: profile.address,
    NFT_INDEX: String(nftIndex)
  };
  delete env.MYAPP_UPLOAD_STORE_PASSWORD;
  delete env.MYAPP_UPLOAD_KEY_PASSWORD;
  delete env.TW_API_CACHE_FILL;
  return env;
};

const relaunches = new Set(['maestro/import-wallet.yaml', 'maestro/perf-unlock-screen.yaml', 'maestro/perf-jank.yaml']);

const xctraceTemplate = () => process.env.XCTRACE_TEMPLATE || 'Time Profiler';

const usesSessionTrace = () => platform === 'ios' && SESSION_TRACE_TEMPLATES.includes(xctraceTemplate());

// The session process waits for Temple Wallet, attaches once, and appends another
// run only after that process has exited. compare stops it when the version ends.
const startSessionTrace = version => {
  const outDir = path.join(dir, 'artifacts', version.name);
  fs.mkdirSync(outDir, { recursive: true });
  const child = spawn('bash', [path.join(root, 'xctrace-test.sh')], {
    cwd: root,
    env: {
      ...measureEnv(),
      XCTRACE_ROLE: 'session',
      XCTRACE_OUT_DIR: outDir,
      XCTRACE_TEMPLATE: xctraceTemplate(),
      ...(maestroDevice ? { XCTRACE_DEVICE: maestroDevice } : {})
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  const collect = chunk => process.stdout.write(chunk);
  child.stdout.on('data', collect);
  child.stderr.on('data', collect);
  child.on('error', () => {});
  return child;
};

const stopSessionTrace = child =>
  new Promise(resolve => {
    if (!child || child.exitCode !== null || child.signalCode) {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        resolve();
      }
    }, 45000);
    child.once('close', () => {
      clearTimeout(timer);
      resolve();
    });
    try {
      child.kill('SIGINT');
    } catch {
      clearTimeout(timer);
      resolve();
    }
  });

// A driver sometimes never opens its port, or dies in the middle of a command.
// Before the wallet exists, the version starts over. Afterwards the wallet is
// locked and unlocked, and the flow that failed runs once more.
const DRIVER_RESTARTS = 2;
let walletImported = false;
let recoveringDriver = false;

class RestartTests extends Error {
  constructor() {
    super('The UI driver failed before the wallet was imported');
  }
}

const driverTimedOut = result => {
  if (typeof result?.out !== 'string') return false;
  if (platform === 'android') {
    return (
      result.out.includes('AndroidDriverTimeoutException') ||
      result.out.includes('MAESTRO_DRIVER_STALL') ||
      result.out.includes('DeviceServerDiedException')
    );
  }
  return (
    result.out.includes('IOSDriverTimeoutException') ||
    result.out.includes('Address already in use') ||
    result.out.includes('Device unreachable') ||
    result.out.includes('MAESTRO_DRIVER_LOST')
  );
};

const runMaestro = async (flow, log, artifacts, extraEnv = {}) => {
  const env = { ...measureEnv(), ...extraEnv };
  // MAESTRO_MS is the Maestro run. Flushing the trace happens after that line.
  if (platform === 'ios' && artifacts) {
    const traced = await run('bash', [path.join(root, 'xctrace-test.sh')], {
      env: {
        ...env,
        MAESTRO_FLOW: flow,
        MAESTRO_ARTIFACTS: artifacts,
        XCTRACE_OUT_DIR: artifacts,
        // Time Profiler opens in Instruments on the simulator. Animation Hitches
        // needs a physical device; on a simulator it saves an empty .trace shell.
        XCTRACE_TEMPLATE: xctraceTemplate(),
        XCTRACE_SESSION: usesSessionTrace() ? '1' : '0',
        XCTRACE_RELAUNCH: relaunches.has(flow) ? '1' : '0',
        HOST_VIDEO: '0',
        ...(maestroDevice ? { XCTRACE_DEVICE: maestroDevice } : {})
      },
      log
    });
    const timed = traced.out.match(/^MAESTRO_MS (\d+)$/m);
    return {
      ...traced,
      ms: timed ? Number(timed[1]) : traced.ms,
      trace: traceFrom(traced.out, '.trace'),
      video: videoFrom(traced.out)
    };
  }
  // Every Android flow with a folder gets a Perfetto trace, not only the jank probe.
  if (platform === 'android' && artifacts) {
    const traced = await run('bash', [path.join(root, 'android-test.sh'), 'perfetto'], {
      env: {
        ...env,
        SKIP_INSTALL: '1',
        MAESTRO_FLOW: flow,
        MAESTRO_ARTIFACTS: artifacts,
        PERFETTO_OUT: artifacts
      },
      log
    });
    const timed = traced.out.match(/^MAESTRO_MS (\d+)$/m);
    return {
      ...traced,
      ms: timed ? Number(timed[1]) : traced.ms,
      trace: traceFrom(traced.out, '.perfetto-trace'),
      video: videoFrom(traced.out)
    };
  }
  return run('bash', [path.join(root, 'maestro-test.sh'), flow], {
    env: { ...env, ...(artifacts ? { MAESTRO_ARTIFACTS: artifacts } : {}) },
    log
  });
};

const recoverDriver = async log => {
  process.stdout.write('The UI driver stopped answering. Locking and unlocking the wallet, then retrying the last flow.\n');
  recoveringDriver = true;
  try {
    return runMaestro('maestro/perf-lock-unlock.yaml', log);
  } finally {
    recoveringDriver = false;
  }
};

const maestro = async (flow, log, artifacts, extraEnv = {}) => {
  const result = await runMaestro(flow, log, artifacts, extraEnv);
  if (recoveringDriver || !driverTimedOut(result)) return result;
  if (!walletImported) throw new RestartTests();
  const recovered = await recoverDriver(log);
  if (recovered.status !== 0) return result;
  return runMaestro(flow, log, artifacts, extraEnv);
};

const readStats = () => {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(cacheDir, 'stats.json'), 'utf8'));
    return {
      hits: data.hits ?? 0,
      recorded: data.recorded ?? 0,
      throttled: data.throttled ?? 0
    };
  } catch {
    return { hits: 0, recorded: 0, throttled: 0 };
  }
};

const ignoredBuildFiles = () => {
  const files = ['android/local.properties', 'android/sentry.properties', 'ios/sentry.properties', 'ios/.xcode.env.local'];
  for (const name of fs.readdirSync(root)) {
    // .env.perf holds the wallet seed and stays in this checkout. The release build reads .env.
    if (name === '.env' || (name.startsWith('.env.') && name !== '.env.dist' && name !== '.env.perf')) files.push(name);
  }
  const appDir = path.join(root, 'android', 'app');
  if (fs.existsSync(appDir)) {
    for (const name of fs.readdirSync(appDir)) {
      if (name.endsWith('.keystore') && name !== 'debug.keystore') files.push(path.join('android', 'app', name));
    }
  }
  return files;
};

/** A worktree has no ignored files. Copy the ones a release build reads. */
const copyIgnoredBuildFiles = dest => {
  const copied = [];
  for (const relative of ignoredBuildFiles()) {
    const from = path.join(root, relative);
    if (!fs.existsSync(from) || !fs.statSync(from).isFile()) continue;
    const to = path.join(dest, relative);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
    copied.push(relative);
  }
  if (copied.length) process.stdout.write(`Copied ignored build files: ${copied.join(', ')}\n`);
};

const checkoutDirectory = source => {
  const direct = source === '.' ? root : path.resolve(source);
  return fs.existsSync(path.join(direct, 'package.json')) ? direct : null;
};

// Release builds embed .env, so a changed file is a different app than this commit.
const envStamp = () => {
  const file = path.join(root, '.env');
  const data = fs.existsSync(file) ? fs.readFileSync(file) : Buffer.alloc(0);
  return crypto.createHash('sha256').update(data).digest('hex').slice(0, 16);
};

const artifactIn = cachePath =>
  path.join(cachePath, platform === 'android' ? 'app-release.apk' : 'TempleWallet.app');

const artifactReady = file =>
  platform === 'android' ? fs.existsSync(file) && fs.statSync(file).isFile() : fs.existsSync(file);

const resolveCommit = async source => {
  const parsed = await run('git', ['rev-parse', '--verify', `${source}^{commit}`], { quiet: true });
  const commit = parsed.out.trim().split('\n').pop()?.trim() ?? '';
  if (parsed.status !== 0 || !/^[0-9a-f]{40}$/.test(commit)) throw new Error(`Could not resolve ${source}`);
  return commit;
};

const prepare = async version => {
  const direct = checkoutDirectory(version.source);
  if (direct) return { checkout: direct, cachePath: null, artifact: null, commit: null };

  const commit = await resolveCommit(version.source);
  const cachePath = path.join(buildCacheRoot, platform, `${commit}-${envStamp()}`);
  const artifact = artifactIn(cachePath);
  if (artifactReady(artifact)) {
    process.stdout.write(`Using cached ${platform} build ${commit.slice(0, 12)}\n`);
    return { checkout: null, cachePath, artifact, commit };
  }

  const dest = path.join(dir, 'src', version.name);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const added = await run('git', ['worktree', 'add', '--detach', dest, commit], { cwd: root });
  if (added.status !== 0) throw new Error(`Could not check out ${version.source}`);
  copyIgnoredBuildFiles(dest);
  const installed = await run('yarn', ['install'], { cwd: dest });
  if (installed.status !== 0) throw new Error(`yarn install failed in ${dest}`);
  if (platform === 'ios' && !fs.existsSync(path.join(dest, 'ios', 'Pods'))) {
    const pods = await run('yarn', ['ios:pods'], { cwd: dest });
    if (pods.status !== 0) throw new Error(`pod install failed in ${dest}`);
  }
  return { checkout: dest, cachePath, artifact: null, commit };
};

const hermesMap = version => path.join(dir, 'artifacts', version.name, 'hermes', 'bundle.map');

const placeHermesMap = version => {
  const dest = hermesMap(version);
  if (fs.existsSync(dest) || !version.cachePath) return;
  const cached = path.join(version.cachePath, 'bundle.map');
  if (!fs.existsSync(cached)) return;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(cached, dest);
};

const install = version => {
  const { checkout, cachePath, artifact } = version;
  const script = platform === 'android' ? 'android-test.sh' : 'ios-hermes.sh';
  const map = hermesMap(version);
  if (artifact) {
    placeHermesMap(version);
    return run('bash', [path.join(root, script), 'install-cached', artifact], {
      env: { ...process.env, ...deviceEnv(), APP_ID: appId }
    });
  }
  if (
    platform === 'android' &&
    (!process.env.MYAPP_UPLOAD_STORE_PASSWORD || !process.env.MYAPP_UPLOAD_KEY_PASSWORD)
  ) {
    throw new Error('Set MYAPP_UPLOAD_STORE_PASSWORD and MYAPP_UPLOAD_KEY_PASSWORD in .env.perf.');
  }
  const env = {
    ...process.env,
    ...deviceEnv(),
    CHECKOUT: checkout,
    APP_ID: appId,
    SENTRY_DISABLE_AUTO_UPLOAD: 'true',
    SOURCEMAP_FILE: map,
    HERMES_SOURCEMAP: map
  };
  if (cachePath) env.BUILD_CACHE = cachePath;
  return run('bash', [path.join(root, script), 'install'], { env });
};

const savedPaths = output => [...output.matchAll(/^Saved (.+)$/gm)].map(match => match[1].trim());

const traceFrom = (output, suffix) => savedPaths(output).find(file => file.endsWith(suffix)) ?? null;

const videoFrom = output =>
  savedPaths(output).filter(file => file.endsWith('.mp4') || file.endsWith('.webm')).at(-1) ?? null;

const jank = (log, artifacts) => maestro('maestro/perf-jank.yaml', log, artifacts);

const annotate = async result => {
  const counted = result.trace ? await countFreezes(platform, result.trace, appId) : null;
  return { ...result, freezes: counted?.freezes ?? null, freezeMs: counted?.longestMs ?? null };
};

const collectHermes = (version, artifacts, startedAt) => {
  const script = platform === 'android' ? 'android-test.sh' : 'ios-hermes.sh';
  return run('bash', [path.join(root, script), 'collect'], {
    env: {
      ...measureEnv(),
      HERMES_OUT: artifacts,
      HERMES_SOURCEMAP: hermesMap(version),
      HERMES_STARTED: String(Math.floor(startedAt / 1000))
    }
  });
};

// A relaunch drops samples that were recorded in the previous process, so those
// flows start sampling themselves once the new process is up. Every other flow
// is bracketed here. The stop link writes the file the collect step converts.
const maestroProfiled = async (version, flow, log, artifacts, extraEnv) => {
  const startedAt = Date.now();
  if (!relaunches.has(flow)) await maestro('maestro/hermes-start.yaml', log);
  const result = await maestro(flow, log, artifacts, extraEnv);
  await maestro('maestro/hermes-stop.yaml', log);
  await collectHermes(version, path.join(artifacts, 'hermes'), startedAt);
  return result;
};

const collectCrashes = async (version, startedAt) => {
  const dest = path.join(dir, 'artifacts', version.name, 'crashes');
  if (platform === 'ios') {
    const reports = path.join(process.env.HOME ?? '', 'Library', 'Logs', 'DiagnosticReports');
    if (!fs.existsSync(reports)) return;
    const copied = [];
    for (const name of fs.readdirSync(reports)) {
      if (!/^TempleWallet.*\.ips$/.test(name)) continue;
      const from = path.join(reports, name);
      if (fs.statSync(from).mtimeMs < startedAt - 5000) continue;
      fs.mkdirSync(dest, { recursive: true });
      fs.copyFileSync(from, path.join(dest, name));
      copied.push(name);
    }
    if (copied.length) process.stdout.write(`Copied crash reports: ${copied.join(', ')}\n`);
    return;
  }
  const started = new Date(startedAt - 5000);
  const pad = value => String(value).padStart(2, '0');
  const from = `${pad(started.getMonth() + 1)}-${pad(started.getDate())} ${pad(started.getHours())}:${pad(started.getMinutes())}:${pad(started.getSeconds())}.000`;
  // adb logcat waits forever when no emulator is connected. devices returns immediately.
  const listed = await run('adb', ['devices'], { quiet: true, timeoutMs: 5000 });
  if (listed.status !== 0 || !listed.out.includes('\tdevice')) return;
  const crashed = await run('adb', ['logcat', '-b', 'crash', '-d', '-t', from], {
    quiet: true,
    timeoutMs: 15000
  });
  const body = crashed.out
    .split('\n')
    .filter(line => line && !line.startsWith('---------'))
    .join('\n');
  if (crashed.status !== 0 || !body.trim()) return;
  fs.mkdirSync(dest, { recursive: true });
  fs.writeFileSync(path.join(dest, 'logcat-crash.txt'), `${body}\n`);
  process.stdout.write(`Saved ${path.join(dest, 'logcat-crash.txt')}\n`);
};

const measure = async version => {
  for (let attempt = 0; attempt <= DRIVER_RESTARTS; attempt += 1) {
    walletImported = false;
    try {
      await measureOnce(version);
      return;
    } catch (error) {
      if (!(error instanceof RestartTests)) throw error;
      if (attempt === DRIVER_RESTARTS) {
        process.stdout.write('Android driver timed out before the wallet was imported. This version stops here.\n');
        return;
      }
      process.stdout.write('Android driver timed out before the wallet was imported. Restarting these tests.\n');
    }
  }
};

const measureOnce = async version => {
  const startedAt = Date.now();
  const slot = name => path.join(dir, 'artifacts', version.name, name);
  let sessionTrace = null;
  try {
    const log = probe => path.join(dir, `${version.name}-${probe}.log`);
    const setupLog = log('setup');
    fs.writeFileSync(setupLog, '');
    // Empty logs stay behind when setup stops, so the report treats those probes as unfinished.
    for (const probe of activeProbes) fs.writeFileSync(log(probe), '');

    const installed = await install(version);
    fs.appendFileSync(setupLog, installed.out);
    if (installed.status !== 0) {
      throw new Error(`The release build of ${version.name} failed. The log is ${setupLog}`);
    }

    if (usesSessionTrace()) sessionTrace = startSessionTrace(version);

    const imported = await maestroProfiled(version, 'maestro/import-wallet.yaml', setupLog, slot('setup-import'));
    if (imported.status !== 0) return;
    walletImported = true;
    // Maestro's long press always lasts 3s. Settings opens Debug after 4s, so the
    // hold is injected here and the flow continues in Maestro.
    const openDebug = async artifactsName => {
      const hold = () =>
        run(process.execPath, [path.join(root, 'perf', 'long-press-settings.mjs')], {
          env: { ...measureEnv(), MAESTRO_ARTIFACTS: slot(artifactsName) },
          log: setupLog
        });
      let held = await hold();
      if (driverTimedOut(held)) {
        const recovered = await recoverDriver(setupLog);
        if (recovered.status === 0) held = await hold();
      }
      return held;
    };
    const held = await openDebug('setup-settings');
    if (held.status !== 0) return;

    if (flowName === 'nfts-stress') {
      const stressLog = log('nfts-stress');
      for (let index = 0; index < NFT_STRESS_ACCOUNTS.length; index += 1) {
        if (index > 0) {
          const opened = await openDebug(`nfts-stress-${index + 1}-settings`);
          if (opened.status !== 0) return;
        }
        const [name, address] = NFT_STRESS_ACCOUNTS[index];
        const accountEnv = { WHALE_NAME: name, WHALE_ADDRESS: address };
        const imported = await maestroProfiled(
          version,
          'maestro/perf-watch-only.yaml',
          stressLog,
          slot(`nfts-stress-${index + 1}-import`),
          accountEnv
        );
        if (imported.status !== 0) return;
        // The Android driver connection dies after about ten minutes, and one
        // scroll direction already lasts that long. Each piece is its own process.
        // A driver death must not lock the wallet: that would leave the NFT list.
        const runs = [];
        const stressPiece = async (flow, artifactsName) => {
          const artifacts = slot(artifactsName);
          const startedAt = Date.now();
          await maestro('maestro/hermes-start.yaml', stressLog);
          const result = await runMaestro(flow, stressLog, artifacts, accountEnv);
          await maestro('maestro/hermes-stop.yaml', stressLog);
          await collectHermes(version, path.join(artifacts, 'hermes'), startedAt);
          const counted = await annotate(result);
          runs.push(counted);
          return counted;
        };
        const report = ok => {
          const freezes = runs.map(result => result.freezes).filter(value => value != null);
          const freezeMs = runs.map(result => result.freezeMs).filter(value => value != null);
          resultLine(stressLog, {
            probe: 'nfts-stress',
            account: address,
            ms: runs.reduce((sum, result) => sum + (result.ms ?? 0), 0),
            freezes: freezes.length ? freezes.reduce((sum, value) => sum + value, 0) : null,
            freezeMs: freezeMs.length ? Math.max(...freezeMs) : null,
            ok
          });
        };
        const scrollTo = async (flow, marker, label) => {
          for (let chunk = 1; chunk <= 4; chunk += 1) {
            const result = await stressPiece(flow, `nfts-stress-${index + 1}-${label}-${chunk}`);
            if (result.status === 0) return true;
            if (driverTimedOut(result) || !result.out?.includes(marker)) return false;
          }
          return false;
        };
        const openedPage = await stressPiece('maestro/perf-nfts-stress.yaml', `nfts-stress-${index + 1}-open`);
        if (openedPage.status !== 0 || !(await scrollTo('maestro/perf-nfts-stress-down.yaml', 'Collectibles/Item/Last', 'down'))) {
          report(false);
          return;
        }
        if (!(await scrollTo('maestro/perf-nfts-stress-up.yaml', 'Collectibles/Item/First', 'up'))) {
          report(false);
          return;
        }
        const revealed = await stressPiece('maestro/perf-nfts-stress-reveal.yaml', `nfts-stress-${index + 1}-reveal`);
        if (revealed.status !== 0) {
          report(false);
          return;
        }
        const onCollection = await runMaestro(
          'maestro/perf-nfts-stress-on-collection.yaml',
          stressLog,
          undefined,
          accountEnv
        );
        if (driverTimedOut(onCollection)) {
          report(false);
          return;
        }
        if (onCollection.status === 0) {
          const scrolled = await scrollTo('maestro/perf-collection-right.yaml', 'Collection/Item/Last', 'collection-right');
          if (!scrolled || !(await scrollTo('maestro/perf-collection-left.yaml', 'Collection/Item/First', 'collection-left'))) {
            report(false);
            return;
          }
        }
        const returned = await stressPiece('maestro/perf-nfts-stress-return.yaml', `nfts-stress-${index + 1}-return`);
        report(returned.status === 0);
        if (returned.status !== 0) return;
      }
      if (warmup) {
        const filled = await run('python3', [path.join(root, 'api-cache.py'), '--fill'], {
          env: { ...process.env, TW_API_CACHE: cacheDir },
          log: stressLog
        });
        if (filled.status !== 0) return;
      }
      return;
    }

    const watched = await maestroProfiled(version, 'maestro/perf-watch-only.yaml', setupLog, slot('setup-watch'));
    if (watched.status !== 0) return;
    const accounts = await maestroProfiled(version, 'maestro/perf-create-accounts.yaml', setupLog, slot('setup-accounts'));
    if (accounts.status !== 0) return;

    if (warmup) {
      const filled = await run('python3', [path.join(root, 'api-cache.py'), '--fill'], {
        env: { ...process.env, TW_API_CACHE: cacheDir },
        log: setupLog
      });
      if (filled.status !== 0) return;
    }

    const runs = async (times, once) => {
      for (let index = 0; index < times; index += 1) await once(index);
    };

    if (activeProbes.includes('unlock')) {
      const unlockLog = log('unlock');
      await runs(repeatCount('unlock'), async index => {
        const screen = await annotate(
          await maestroProfiled(version, 'maestro/perf-unlock-screen.yaml', unlockLog, slot(`unlock-${index + 1}-screen`))
        );
        const wallet = await annotate(
          await maestroProfiled(version, 'maestro/perf-unlock-wallet.yaml', unlockLog, slot(`unlock-${index + 1}-wallet`))
        );
        resultLine(unlockLog, {
          probe: 'unlock',
          screenMs: screen.ms,
          walletMs: wallet.ms,
          screenFreezes: screen.freezes,
          screenFreezeMs: screen.freezeMs,
          walletFreezes: wallet.freezes,
          walletFreezeMs: wallet.freezeMs,
          ok: screen.status === 0 && wallet.status === 0
        });
      });
    }

    const tokensLog = log('tokens');
    const runTokens = async index => {
    const tokensOpen = await annotate(
      await maestroProfiled(version, 'maestro/perf-tokens-open.yaml', tokensLog, slot(`tokens-${index + 1}-open`))
    );
    const tokensScroll = await annotate(
      await maestroProfiled(version, 'maestro/perf-tokens-scroll.yaml', tokensLog, slot(`tokens-${index + 1}-scroll`))
    );
      resultLine(tokensLog, {
        probe: 'tokens',
        openMs: tokensOpen.ms,
        scrollMs: tokensScroll.ms,
        openFreezes: tokensOpen.freezes,
        openFreezeMs: tokensOpen.freezeMs,
        scrollFreezes: tokensScroll.freezes,
        scrollFreezeMs: tokensScroll.freezeMs,
        reached: tokensOpen.status === 0,
        ok: tokensOpen.status === 0 && tokensScroll.status === 0
      });
      return tokensOpen.status === 0 && tokensScroll.status === 0;
    };

    const nftsLog = log('nfts');
    const runNfts = async index => {
    const nftsOpen = await annotate(
      await maestroProfiled(version, 'maestro/perf-nfts-open.yaml', nftsLog, slot(`nfts-${index + 1}-open`))
    );
    const nftsScroll = await annotate(
      await maestroProfiled(version, 'maestro/perf-nfts-scroll.yaml', nftsLog, slot(`nfts-${index + 1}-scroll`))
    );
      resultLine(nftsLog, {
        probe: 'nfts',
        openMs: nftsOpen.ms,
        scrollMs: nftsScroll.ms,
        openFreezes: nftsOpen.freezes,
        openFreezeMs: nftsOpen.freezeMs,
        scrollFreezes: nftsScroll.freezes,
        scrollFreezeMs: nftsScroll.freezeMs,
        reached: nftsOpen.status === 0,
        ok: nftsOpen.status === 0 && nftsScroll.status === 0
      });
      return nftsOpen.status === 0 && nftsScroll.status === 0;
    };

    if (flowName === 'network') {
      const networkLog = log('network');
      await runs(repeatCount('network'), async index => {
        const before = readStats();
        const tokensOk = await runTokens(index);
        const nftsOk = await runNfts(index);
        const after = readStats();
        resultLine(networkLog, {
          probe: 'network',
          hits: after.hits - before.hits,
          recorded: after.recorded - before.recorded,
          throttled: after.throttled - before.throttled,
          ok: tokensOk && nftsOk
        });
      });
    } else {
      const before = activeProbes.includes('network') ? readStats() : null;
      if (activeProbes.includes('tokens')) await runs(repeatCount('tokens'), runTokens);
      if (activeProbes.includes('nfts')) await runs(repeatCount('nfts'), runNfts);
      if (before) {
        const after = readStats();
        resultLine(log('network'), {
          probe: 'network',
          hits: after.hits - before.hits,
          recorded: after.recorded - before.recorded,
          throttled: after.throttled - before.throttled
        });
      }
    }

    const runCounted = async (probe, flow) => {
      const probeLog = log(probe);
      await runs(repeatCount(probe), async index => {
        const result = await annotate(
          await maestroProfiled(version, flow, probeLog, slot(`${probe}-${index + 1}`))
        );
        resultLine(probeLog, {
          probe,
          freezes: result.freezes,
          freezeMs: result.freezeMs,
          ok: result.status === 0
        });
      });
    };

    if (activeProbes.includes('send')) {
      const sendLog = log('send');
      await runs(repeatCount('send'), async index => {
        // Send is disabled on the watch-only account. Measure it from Account 1, then return.
        const onHdAccount = await maestro('maestro/perf-select-account.yaml', sendLog, undefined, {
          ACCOUNT_QUERY: 'Account 1'
        });
        if (onHdAccount.status !== 0) {
          resultLine(sendLog, {
            probe: 'send',
            freezes: null,
            freezeMs: null,
            ok: false
          });
          return;
        }
        const result = await annotate(
          await maestroProfiled(version, 'maestro/perf-send.yaml', sendLog, slot(`send-${index + 1}`))
        );
        const backToWhale = await maestro('maestro/perf-select-account.yaml', sendLog, undefined, {
          ACCOUNT_QUERY: profile.name
        });
        resultLine(sendLog, {
          probe: 'send',
          freezes: result.freezes,
          freezeMs: result.freezeMs,
          ok: result.status === 0 && backToWhale.status === 0
        });
      });
    }
    if (activeProbes.includes('activity')) await runCounted('activity', 'maestro/perf-activity.yaml');
    if (activeProbes.includes('assets')) await runCounted('assets', 'maestro/perf-assets.yaml');
    if (activeProbes.includes('collectible')) await runCounted('collectible', 'maestro/perf-collectible.yaml');

    if (activeProbes.includes('buy')) {
      const buyLog = log('buy');
      await runs(repeatCount('buy'), async index => {
        const onHdAccount = await maestro('maestro/perf-select-account.yaml', buyLog, undefined, {
          ACCOUNT_QUERY: 'Account 1'
        });
        if (onHdAccount.status !== 0) {
          resultLine(buyLog, {
            probe: 'buy',
            cryptoFreezes: null,
            cryptoFreezeMs: null,
            cardFreezes: null,
            cardFreezeMs: null,
            ok: false
          });
          return;
        }
        const crypto = await annotate(
          await maestroProfiled(version, 'maestro/perf-buy-crypto.yaml', buyLog, slot(`buy-${index + 1}-crypto`))
        );
        const card = await annotate(
          await maestroProfiled(version, 'maestro/perf-buy-card.yaml', buyLog, slot(`buy-${index + 1}-card`))
        );
        await maestro('maestro/perf-select-account.yaml', buyLog, undefined, { ACCOUNT_QUERY: profile.name });
        resultLine(buyLog, {
          probe: 'buy',
          cryptoFreezes: crypto.freezes,
          cryptoFreezeMs: crypto.freezeMs,
          cardFreezes: card.freezes,
          cardFreezeMs: card.freezeMs,
          ok: crypto.status === 0 && card.status === 0
        });
      });
    }

    if (activeProbes.includes('jank')) {
      const jankLog = log('jank');
      await runs(repeatCount('jank'), async index => {
        const jankSlot = slot(`jank-${index + 1}`);
        const jankStarted = Date.now();
        const traced = await annotate(await jank(jankLog, jankSlot));
        await maestro('maestro/hermes-stop.yaml', jankLog);
        await collectHermes(version, path.join(jankSlot, 'hermes'), jankStarted);
        resultLine(jankLog, {
          probe: 'jank',
          trace: traced.trace,
          video: traced.video,
          freezes: traced.freezes,
          freezeMs: traced.freezeMs,
          ok: traced.status === 0
        });
      });
    }
  } finally {
    await stopSessionTrace(sessionTrace);
    await collectCrashes(version, startedAt);
  }
};

const bootedIosSimulators = async () => {
  const listed = await run('xcrun', ['simctl', 'list', 'devices', 'booted'], { quiet: true });
  if (listed.status !== 0) throw new Error('Could not list booted iOS simulators');
  return [...listed.out.matchAll(/\(([0-9A-Fa-f-]{36})\) \(Booted\)/g)].map(match => match[1]);
};

const main = async () => {
  if (platform === 'ios') {
    maestroDevice = process.env.MAESTRO_DEVICE || process.env.HERMES_DEVICE || '';
    if (!maestroDevice) {
      const booted = await bootedIosSimulators();
      if (booted.length !== 1) {
        throw new Error(
          booted.length
            ? 'More than one iOS simulator is booted. Set HERMES_DEVICE to the one that should run the comparison.'
            : 'Boot one iOS simulator before an iOS comparison.'
        );
      }
      maestroDevice = booted[0];
    }
    process.stdout.write(`Maestro will use iOS simulator ${maestroDevice}\n`);
  }

  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(cacheDir, { recursive: true });
  process.stdout.write(`Comparison: ${dir}\n`);
  process.stdout.write(`API cache: ${cacheDir}\n`);
  process.stdout.write(`Watch-only ${profileName}: ${profile.address}\n`);
  process.stdout.write(`Collectible cell index: ${nftIndex}\n`);
  if (flowName) process.stdout.write(`Flow ${flowName}, ${repeatCount(flowName)} iteration(s)\n`);

  const builds = [];
  for (const version of versions) {
    const prepared = await prepare(version);
    builds.push({ name: version.name, source: version.source, ...prepared });
  }
  fs.writeFileSync(
    path.join(dir, 'builds.json'),
    JSON.stringify(
      builds.map(({ name, source, commit, checkout, cachePath }) => ({ name, source, commit, checkout, cachePath })),
      null,
      2
    )
  );

  for (const build of builds) {
    process.stdout.write(`\n${build.name} (${build.source})\n`);
    await measure(build);
  }

  writeReport(dir);
};

main().catch(error => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
