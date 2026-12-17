// Drive Maestro, keep the iOS session trace, and continue a scroll the driver could not finish.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import { hermesMap } from './compare-build.mjs';
import { run } from './compare-run.mjs';
import { countFreezes } from './freezes.mjs';

// These Instruments templates record once for the whole version, into one .trace.
// Allocations injects into the app, and a second attach on that same process freezes it.
// Add a template name here to record it the same way.
const SESSION_TRACE_TEMPLATES = ['Allocations', 'Activity Monitor'];

const relaunches = new Set(['maestro/import-wallet.yaml', 'maestro/perf-unlock-screen.yaml', 'maestro/perf-jank.yaml']);

// One direction of a long list can outlive the Android driver. Each extra process
// continues the same screen, and locking the wallet would leave that list.
const SCROLL_ATTEMPTS = 4;

const xctraceTemplate = () => process.env.XCTRACE_TEMPLATE || 'Time Profiler';

export const usesSessionTrace = ctx => ctx.platform === 'ios' && SESSION_TRACE_TEMPLATES.includes(xctraceTemplate());

export const measureEnv = ctx => {
  const env = {
    ...process.env,
    ...(ctx.maestroDevice ? { MAESTRO_DEVICE: ctx.maestroDevice, HERMES_DEVICE: ctx.maestroDevice } : {}),
    APP_ID: ctx.appId,
    HERMES_PROFILE: '1',
    WHALE_NAME: ctx.profile.name,
    WHALE_ADDRESS: ctx.profile.address,
    NFT_INDEX: String(ctx.nftIndex)
  };
  delete env.MYAPP_UPLOAD_STORE_PASSWORD;
  delete env.MYAPP_UPLOAD_KEY_PASSWORD;
  delete env.TW_API_CACHE_FILL;
  return env;
};

// The session process waits for Temple Wallet, attaches once, and appends another
// run only after that process has exited. compare stops it when the version ends.
export const startSessionTrace = (ctx, version) => {
  const outDir = path.join(ctx.dir, 'artifacts', version.name);
  fs.mkdirSync(outDir, { recursive: true });
  const child = spawn('bash', [path.join(ctx.root, 'xctrace-test.sh')], {
    cwd: ctx.root,
    env: {
      ...measureEnv(ctx),
      XCTRACE_ROLE: 'session',
      XCTRACE_OUT_DIR: outDir,
      XCTRACE_TEMPLATE: xctraceTemplate(),
      ...(ctx.maestroDevice ? { XCTRACE_DEVICE: ctx.maestroDevice } : {})
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  const collect = chunk => process.stdout.write(chunk);
  child.stdout.on('data', collect);
  child.stderr.on('data', collect);
  child.on('error', () => {});
  return child;
};

export const stopSessionTrace = child =>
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
export class RestartTests extends Error {
  constructor() {
    super('The UI driver failed before the wallet was imported');
  }
}

export const driverTimedOut = (ctx, result) => {
  if (typeof result?.out !== 'string') return false;
  if (ctx.platform === 'android') {
    return (
      result.out.includes('AndroidDriverTimeoutException') ||
      result.out.includes('MAESTRO_DRIVER_STALL') ||
      result.out.includes('DeviceServerDiedException') ||
      result.out.includes('DeviceCallFailedException')
    );
  }
  return (
    result.out.includes('IOSDriverTimeoutException') ||
    result.out.includes('Address already in use') ||
    result.out.includes('Device unreachable') ||
    result.out.includes('MAESTRO_DRIVER_LOST')
  );
};

const traceFrom = (output, suffix) =>
  [...output.matchAll(/^Saved (.+)$/gm)].map(match => match[1].trim()).find(file => file.endsWith(suffix)) ?? null;

const videoFrom = output =>
  [...output.matchAll(/^Saved (.+)$/gm)]
    .map(match => match[1].trim())
    .filter(file => file.endsWith('.mp4') || file.endsWith('.webm'))
    .at(-1) ?? null;

export const runMaestro = async (ctx, flow, log, artifacts, extraEnv = {}) => {
  const env = { ...measureEnv(ctx), ...extraEnv };
  // MAESTRO_MS is the Maestro run. Flushing the trace happens after that line.
  if (ctx.platform === 'ios' && artifacts) {
    const traced = await run('bash', [path.join(ctx.root, 'xctrace-test.sh')], {
      cwd: ctx.root,
      env: {
        ...env,
        MAESTRO_FLOW: flow,
        MAESTRO_ARTIFACTS: artifacts,
        XCTRACE_OUT_DIR: artifacts,
        // Time Profiler opens in Instruments on the simulator. Animation Hitches
        // needs a physical device; on a simulator it saves an empty .trace shell.
        XCTRACE_TEMPLATE: xctraceTemplate(),
        XCTRACE_SESSION: usesSessionTrace(ctx) ? '1' : '0',
        XCTRACE_RELAUNCH: relaunches.has(flow) ? '1' : '0',
        HOST_VIDEO: '0',
        ...(ctx.maestroDevice ? { XCTRACE_DEVICE: ctx.maestroDevice } : {})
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
  if (ctx.platform === 'android' && artifacts) {
    const traced = await run('bash', [path.join(ctx.root, 'android-test.sh'), 'perfetto'], {
      cwd: ctx.root,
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
  return run('bash', [path.join(ctx.root, 'maestro-test.sh'), flow], {
    cwd: ctx.root,
    env: { ...env, ...(artifacts ? { MAESTRO_ARTIFACTS: artifacts } : {}) },
    log
  });
};

export const recoverDriver = async (ctx, log) => {
  process.stdout.write('The UI driver stopped answering. Locking and unlocking the wallet, then retrying the last flow.\n');
  ctx.recoveringDriver = true;
  try {
    return runMaestro(ctx, 'maestro/perf-lock-unlock.yaml', log);
  } finally {
    ctx.recoveringDriver = false;
  }
};

export const maestro = async (ctx, flow, log, artifacts, extraEnv = {}) => {
  const result = await runMaestro(ctx, flow, log, artifacts, extraEnv);
  if (ctx.recoveringDriver || !driverTimedOut(ctx, result)) return result;
  if (!ctx.walletImported) throw new RestartTests();
  const recovered = await recoverDriver(ctx, log);
  if (recovered.status !== 0) return result;
  return runMaestro(ctx, flow, log, artifacts, extraEnv);
};

export const annotate = async (ctx, result) => {
  const counted = result.trace ? await countFreezes(ctx.platform, result.trace, ctx.appId) : null;
  return { ...result, freezes: counted?.freezes ?? null, freezeMs: counted?.longestMs ?? null };
};

export const collectHermes = (ctx, version, artifacts, startedAt) => {
  const script = ctx.platform === 'android' ? 'android-test.sh' : 'ios-hermes.sh';
  return run('bash', [path.join(ctx.root, script), 'collect'], {
    cwd: ctx.root,
    env: {
      ...measureEnv(ctx),
      HERMES_OUT: artifacts,
      HERMES_SOURCEMAP: hermesMap(ctx, version),
      HERMES_STARTED: String(Math.floor(startedAt / 1000))
    }
  });
};

// A relaunch drops samples that were recorded in the previous process, so those
// flows start sampling themselves once the new process is up. Every other flow
// is bracketed here. The stop link writes the file the collect step converts.
export const maestroProfiled = async (ctx, version, flow, log, artifacts, extraEnv) => {
  const startedAt = Date.now();
  if (!relaunches.has(flow)) await maestro(ctx, 'maestro/hermes-start.yaml', log);
  const result = await maestro(ctx, flow, log, artifacts, extraEnv);
  await maestro(ctx, 'maestro/hermes-stop.yaml', log);
  await collectHermes(ctx, version, path.join(artifacts, 'hermes'), startedAt);
  return result;
};

const scrollStillRunning = (ctx, result, edges) => {
  if (result.status === 0) return false;
  if (driverTimedOut(ctx, result)) return true;
  return edges.some(edge => result.out?.includes(edge));
};

const combineScroll = runs => {
  const freezes = runs.map(result => result.freezes).filter(value => value != null);
  const freezeMs = runs.map(result => result.freezeMs).filter(value => value != null);
  return {
    status: runs.at(-1)?.status ?? 1,
    ms: runs.reduce((sum, result) => sum + (result.ms ?? 0), 0),
    freezes: freezes.length ? freezes.reduce((sum, value) => sum + value, 0) : null,
    freezeMs: freezeMs.length ? Math.max(...freezeMs) : null,
    out: runs.map(result => result.out ?? '').join('\n')
  };
};

export const finishScroll = async (ctx, version, flow, log, artifactsName, edges) => {
  const runs = [];
  for (let attempt = 1; attempt <= SCROLL_ATTEMPTS; attempt += 1) {
    const folder = attempt === 1 ? artifactsName : `${artifactsName}-${attempt}`;
    const artifacts = path.join(ctx.dir, 'artifacts', version.name, folder);
    const startedAt = Date.now();
    await runMaestro(ctx, 'maestro/hermes-start.yaml', log);
    const result = await runMaestro(ctx, flow, log, artifacts);
    await runMaestro(ctx, 'maestro/hermes-stop.yaml', log);
    await collectHermes(ctx, version, path.join(artifacts, 'hermes'), startedAt);
    runs.push(await annotate(ctx, result));
    if (!scrollStillRunning(ctx, runs.at(-1), edges)) break;
  }
  return combineScroll(runs);
};

export const collectCrashes = async (ctx, version, startedAt) => {
  const dest = path.join(ctx.dir, 'artifacts', version.name, 'crashes');
  if (ctx.platform === 'ios') {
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
  const listed = await run('adb', ['devices'], { cwd: ctx.root, quiet: true, timeoutMs: 5000 });
  if (listed.status !== 0 || !listed.out.includes('\tdevice')) return;
  const crashed = await run('adb', ['logcat', '-b', 'crash', '-d', '-t', from], {
    cwd: ctx.root,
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
