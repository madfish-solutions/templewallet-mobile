// Build two git versions, warm the API cache, and measure the same watch-only wallet.
//   node perf/compare.mjs --platform android base=$(git merge-base HEAD origin/development) mine=.
//   node perf/compare.mjs --platform ios --profile etherlink base=... mine=.
//   node perf/compare.mjs --platform ios --account tz1... --flow nfts base=... mine=.
//
// Argument parsing, release builds, Maestro, and the probes live in the compare-*.mjs files.
// Start the proxy first. TW_API_CACHE is read from .env.perf.
// Unset, both this script and the proxy use <repo>/api-cache:
//   TW_API_CACHE_FILL=1 python3 api-cache.py --serve
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import dotenv from 'dotenv';

import { prepareVersion } from './compare-build.mjs';
import { parseArgs } from './compare-cli.mjs';
import { measureVersion } from './compare-probes.mjs';
import { run } from './compare-run.mjs';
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

const options = parseArgs(process.argv.slice(2));
const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
const ctx = {
  ...options,
  root,
  nftIndex: Math.floor(Math.random() * 3),
  maestroDevice: '',
  walletImported: false,
  recoveringDriver: false,
  dir: path.resolve(options.outDir ?? path.join(root, 'perf', 'out', `cmp-${stamp}`)),
  cacheDir: '',
  buildCacheRoot: path.join(root, 'perf', 'out', 'builds')
};
// The same directory api-cache.py uses when TW_API_CACHE is unset: <repo>/api-cache.
// A relative value is resolved from the repo root, matching cache_dir() in that script.
ctx.cacheDir = path.resolve(root, process.env.TW_API_CACHE || 'api-cache');

const PROXY_PORT = 8080;
const PROXY_MARKER = path.join(root, 'perf', 'out', 'api-cache-proxy.json');

const sameDir = (left, right) => {
  const normalize = dir => {
    const resolved = path.resolve(dir);
    try {
      return fs.realpathSync(resolved);
    } catch {
      try {
        return path.join(fs.realpathSync(path.dirname(resolved)), path.basename(resolved));
      } catch {
        return resolved;
      }
    }
  };
  return normalize(left) === normalize(right);
};

const proxyCacheDir = () => {
  try {
    const parsed = JSON.parse(fs.readFileSync(PROXY_MARKER, 'utf8'));
    return typeof parsed.dir === 'string' ? parsed.dir : '';
  } catch {
    return '';
  }
};

const assertProxyCache = () => {
  const actual = proxyCacheDir();
  if (!actual) {
    throw new Error(
      `A proxy is listening on port ${PROXY_PORT}, but its API cache directory is not recorded. Quit it and start python3 api-cache.py --serve again.`
    );
  }
  if (!sameDir(actual, ctx.cacheDir)) {
    throw new Error(
      `The API cache proxy is recording into ${actual}, while this comparison reads ${ctx.cacheDir}. Quit the proxy and start it again so both use the same directory.`
    );
  }
};

const proxyListening = () =>
  new Promise(resolve => {
    const socket = net.connect({ host: '127.0.0.1', port: PROXY_PORT });
    const finish = up => {
      socket.destroy();
      resolve(up);
    };
    socket.setTimeout(400);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });

// A comparison needs the cache proxy for the whole run. --serve starts mitmdump
// again when Mac traffic makes it exit. A proxy that is already listening is
// kept only when it records into this comparison's cache directory.
const ensureProxy = async () => {
  if (await proxyListening()) {
    assertProxyCache();
    return;
  }
  fs.mkdirSync(path.join(root, 'perf', 'out'), { recursive: true });
  const logPath = path.join(root, 'perf', 'out', 'mitmdump.log');
  const log = fs.openSync(logPath, 'a');
  const env = { ...process.env, TW_API_CACHE: ctx.cacheDir };
  delete env.TW_API_CACHE_FILL;
  const child = spawn('python3', [path.join(root, 'api-cache.py'), '--serve'], {
    cwd: root,
    detached: true,
    stdio: ['ignore', log, log],
    env
  });
  child.unref();
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if ((await proxyListening()) && sameDir(proxyCacheDir(), ctx.cacheDir)) {
      process.stdout.write(`API cache proxy was not listening. Started it; log: ${logPath}\n`);
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 300));
  }
  throw new Error(`API cache proxy did not start on port ${PROXY_PORT}. See ${logPath}`);
};

const bootedIosSimulators = async () => {
  const listed = await run('xcrun', ['simctl', 'list', 'devices', 'booted'], { cwd: root, quiet: true });
  if (listed.status !== 0) throw new Error('Could not list booted iOS simulators');
  return [...listed.out.matchAll(/\(([0-9A-Fa-f-]{36})\) \(Booted\)/g)].map(match => match[1]);
};

const main = async () => {
  await ensureProxy();
  if (ctx.platform === 'ios') {
    ctx.maestroDevice = process.env.MAESTRO_DEVICE || process.env.HERMES_DEVICE || '';
    if (!ctx.maestroDevice) {
      const booted = await bootedIosSimulators();
      if (booted.length !== 1) {
        throw new Error(
          booted.length
            ? 'More than one iOS simulator is booted. Set HERMES_DEVICE to the one that should run the comparison.'
            : 'Boot one iOS simulator before an iOS comparison.'
        );
      }
      ctx.maestroDevice = booted[0];
    }
    process.stdout.write(`Maestro will use iOS simulator ${ctx.maestroDevice}\n`);
  } else {
    const storage = await run('bash', [path.join(root, 'perf', 'ensure-android-storage.sh')], { cwd: root });
    if (storage.status !== 0) throw new Error('Android storage check failed');
  }

  fs.mkdirSync(ctx.dir, { recursive: true });
  fs.mkdirSync(ctx.cacheDir, { recursive: true });
  process.stdout.write(`Comparison: ${ctx.dir}\n`);
  process.stdout.write(`API cache: ${ctx.cacheDir}\n`);
  process.stdout.write(`Watch-only account: ${ctx.profile.address}\n`);
  process.stdout.write(`Collectible cell index: ${ctx.nftIndex}\n`);
  if (ctx.flowName) process.stdout.write(`Flow ${ctx.flowName}, ${ctx.repeatCount(ctx.flowName)} iteration(s)\n`);

  const builds = [];
  for (const version of ctx.versions) {
    const prepared = await prepareVersion(ctx, version);
    builds.push({ name: version.name, source: version.source, ...prepared });
  }
  fs.writeFileSync(
    path.join(ctx.dir, 'builds.json'),
    JSON.stringify(
      builds.map(({ name, source, commit, checkout, cachePath }) => ({ name, source, commit, checkout, cachePath })),
      null,
      2
    )
  );

  for (const build of builds) {
    process.stdout.write(`\n${build.name} (${build.source})\n`);
    await measureVersion(ctx, build);
  }

  writeReport(ctx.dir);
};

main().catch(error => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
