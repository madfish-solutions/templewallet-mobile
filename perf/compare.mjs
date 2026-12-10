// Build two git versions, warm the API cache, and measure the same watch-only wallet.
//   node perf/compare.mjs --platform android base=$(git merge-base HEAD origin/development) mine=.
//   node perf/compare.mjs --platform ios --profile etherlink base=... mine=.
//   node perf/compare.mjs --platform ios --account tz1... --flow nfts base=... mine=.
//
// Argument parsing, release builds, Maestro, and the probes live in the compare-*.mjs files.
// Start the proxy first. TW_API_CACHE is read from .env.perf:
//   TW_API_CACHE_FILL=1 mitmdump -s api-cache.py
import fs from 'node:fs';
import path from 'node:path';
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
ctx.cacheDir = path.resolve(process.env.TW_API_CACHE ?? path.join(ctx.dir, 'api-cache'));

const bootedIosSimulators = async () => {
  const listed = await run('xcrun', ['simctl', 'list', 'devices', 'booted'], { cwd: root, quiet: true });
  if (listed.status !== 0) throw new Error('Could not list booted iOS simulators');
  return [...listed.out.matchAll(/\(([0-9A-Fa-f-]{36})\) \(Booted\)/g)].map(match => match[1]);
};

const main = async () => {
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
