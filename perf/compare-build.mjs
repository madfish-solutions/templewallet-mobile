// Check out a git version and install its release build. A cached commit is reused.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { run } from './compare-run.mjs';

const deviceEnv = ctx =>
  ctx.maestroDevice ? { MAESTRO_DEVICE: ctx.maestroDevice, HERMES_DEVICE: ctx.maestroDevice } : {};

const ignoredBuildFiles = root => {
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
const copyIgnoredBuildFiles = (root, dest) => {
  const copied = [];
  for (const relative of ignoredBuildFiles(root)) {
    const from = path.join(root, relative);
    if (!fs.existsSync(from) || !fs.statSync(from).isFile()) continue;
    const to = path.join(dest, relative);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
    copied.push(relative);
  }
  if (copied.length) process.stdout.write(`Copied ignored build files: ${copied.join(', ')}\n`);
};

const checkoutDirectory = (root, source) => {
  const direct = source === '.' ? root : path.resolve(source);
  return fs.existsSync(path.join(direct, 'package.json')) ? direct : null;
};

// Release builds embed .env, so a changed file is a different app than this commit.
const envStamp = root => {
  const file = path.join(root, '.env');
  const data = fs.existsSync(file) ? fs.readFileSync(file) : Buffer.alloc(0);
  return crypto.createHash('sha256').update(data).digest('hex').slice(0, 16);
};

const artifactIn = (ctx, cachePath) =>
  path.join(cachePath, ctx.platform === 'android' ? 'app-release.apk' : 'TempleWallet.app');

const artifactReady = (ctx, file) =>
  ctx.platform === 'android' ? fs.existsSync(file) && fs.statSync(file).isFile() : fs.existsSync(file);

const resolveCommit = async (root, source) => {
  const parsed = await run('git', ['rev-parse', '--verify', `${source}^{commit}`], { cwd: root, quiet: true });
  const commit = parsed.out.trim().split('\n').pop()?.trim() ?? '';
  if (parsed.status !== 0 || !/^[0-9a-f]{40}$/.test(commit)) throw new Error(`Could not resolve ${source}`);
  return commit;
};

export const hermesMap = (ctx, version) => path.join(ctx.dir, 'artifacts', version.name, 'hermes', 'bundle.map');

const placeHermesMap = (ctx, version) => {
  const dest = hermesMap(ctx, version);
  if (fs.existsSync(dest) || !version.cachePath) return;
  const cached = path.join(version.cachePath, 'bundle.map');
  if (!fs.existsSync(cached)) return;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(cached, dest);
};

export const prepareVersion = async (ctx, version) => {
  const { root } = ctx;
  const direct = checkoutDirectory(root, version.source);
  if (direct) return { checkout: direct, cachePath: null, artifact: null, commit: null };

  const commit = await resolveCommit(root, version.source);
  const cachePath = path.join(ctx.buildCacheRoot, ctx.platform, `${commit}-${envStamp(root)}`);
  const artifact = artifactIn(ctx, cachePath);
  if (artifactReady(ctx, artifact)) {
    process.stdout.write(`Using cached ${ctx.platform} build ${commit.slice(0, 12)}\n`);
    return { checkout: null, cachePath, artifact, commit };
  }

  const dest = path.join(ctx.dir, 'src', version.name);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const added = await run('git', ['worktree', 'add', '--detach', dest, commit], { cwd: root });
  if (added.status !== 0) throw new Error(`Could not check out ${version.source}`);
  copyIgnoredBuildFiles(root, dest);
  const installed = await run('yarn', ['install'], { cwd: dest });
  if (installed.status !== 0) throw new Error(`yarn install failed in ${dest}`);
  if (ctx.platform === 'ios' && !fs.existsSync(path.join(dest, 'ios', 'Pods'))) {
    const pods = await run('yarn', ['ios:pods'], { cwd: dest });
    if (pods.status !== 0) throw new Error(`pod install failed in ${dest}`);
  }
  return { checkout: dest, cachePath, artifact: null, commit };
};

export const installVersion = (ctx, version) => {
  const { checkout, cachePath, artifact } = version;
  const script = ctx.platform === 'android' ? 'android-test.sh' : 'ios-hermes.sh';
  const map = hermesMap(ctx, version);
  if (artifact) {
    placeHermesMap(ctx, version);
    return run('bash', [path.join(ctx.root, script), 'install-cached', artifact], {
      cwd: ctx.root,
      env: { ...process.env, ...deviceEnv(ctx), APP_ID: ctx.appId }
    });
  }
  if (
    ctx.platform === 'android' &&
    (!process.env.MYAPP_UPLOAD_STORE_PASSWORD || !process.env.MYAPP_UPLOAD_KEY_PASSWORD)
  ) {
    throw new Error('Set MYAPP_UPLOAD_STORE_PASSWORD and MYAPP_UPLOAD_KEY_PASSWORD in .env.perf.');
  }
  const env = {
    ...process.env,
    ...deviceEnv(ctx),
    CHECKOUT: checkout,
    APP_ID: ctx.appId,
    SENTRY_DISABLE_AUTO_UPLOAD: 'true',
    SOURCEMAP_FILE: map,
    HERMES_SOURCEMAP: map
  };
  if (cachePath) env.BUILD_CACHE = cachePath;
  return run('bash', [path.join(ctx.root, script), 'install'], { cwd: ctx.root, env });
};
