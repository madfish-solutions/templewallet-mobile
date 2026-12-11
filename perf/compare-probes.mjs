// Run one installed version through setup and the selected probes.
import fs from 'node:fs';
import path from 'node:path';

import { installVersion } from './compare-build.mjs';
import {
  annotate,
  collectCrashes,
  collectHermes,
  driverTimedOut,
  finishScroll,
  maestro,
  maestroProfiled,
  measureEnv,
  recoverDriver,
  RestartTests,
  startSessionTrace,
  stopSessionTrace,
  usesSessionTrace
} from './compare-maestro.mjs';
import { resultLine, run } from './compare-run.mjs';

const DRIVER_RESTARTS = 2;

const TOKEN_EDGES = ['Wallet/Token Item/Last', 'Wallet/Token Item/First', 'Wallet/Token Item/Only'];
const COLLECTIBLE_END = ['Collectibles/Item/Last', 'Collectibles/Item/Only'];
const COLLECTIBLE_START = ['Collectibles/Item/First', 'Collectibles/Item/Only'];
const MANAGE_COLLECTIBLE_END = ['Manage Assets/Collectibles Item/Last', 'Manage Assets/Collectibles Item/Only'];
const MANAGE_COLLECTIBLE_START = ['Manage Assets/Collectibles Item/First', 'Manage Assets/Collectibles Item/Only'];

const readStats = ctx => {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(ctx.cacheDir, 'stats.json'), 'utf8'));
    return {
      hits: data.hits ?? 0,
      recorded: data.recorded ?? 0,
      throttled: data.throttled ?? 0
    };
  } catch {
    return { hits: 0, recorded: 0, throttled: 0 };
  }
};

const measureOnce = async (ctx, version) => {
  const startedAt = Date.now();
  const slot = name => path.join(ctx.dir, 'artifacts', version.name, name);
  let sessionTrace = null;
  try {
    const log = probe => path.join(ctx.dir, `${version.name}-${probe}.log`);
    const setupLog = log('setup');
    fs.writeFileSync(setupLog, '');
    // Empty logs stay behind when setup stops, so the report treats those probes as unfinished.
    for (const probe of ctx.activeProbes) fs.writeFileSync(log(probe), '');

    const installed = await installVersion(ctx, version);
    fs.appendFileSync(setupLog, installed.out);
    if (installed.status !== 0) {
      throw new Error(`The release build of ${version.name} failed. The log is ${setupLog}`);
    }

    if (usesSessionTrace(ctx)) sessionTrace = startSessionTrace(ctx, version);

    const imported = await maestroProfiled(ctx, version, 'maestro/import-wallet.yaml', setupLog, slot('setup-import'));
    if (imported.status !== 0) return;
    ctx.walletImported = true;
    // Maestro's long press always lasts 3s. Settings opens Debug after 4s, so the
    // hold is injected here and the flow continues in Maestro.
    const openDebug = async artifactsName => {
      const hold = () =>
        run(process.execPath, [path.join(ctx.root, 'perf', 'long-press-settings.mjs')], {
          cwd: ctx.root,
          env: { ...measureEnv(ctx), MAESTRO_ARTIFACTS: slot(artifactsName) },
          log: setupLog
        });
      let held = await hold();
      if (driverTimedOut(ctx, held)) {
        const recovered = await recoverDriver(ctx, setupLog);
        if (recovered.status === 0) held = await hold();
      }
      return held;
    };
    const held = await openDebug('setup-settings');
    if (held.status !== 0) return;

    const watched = await maestroProfiled(ctx, version, 'maestro/perf-watch-only.yaml', setupLog, slot('setup-watch'));
    if (watched.status !== 0) return;
    const accounts = await maestroProfiled(ctx, version, 'maestro/perf-create-accounts.yaml', setupLog, slot('setup-accounts'));
    if (accounts.status !== 0) return;

    if (ctx.warmup) {
      const filled = await run('python3', [path.join(ctx.root, 'api-cache.py'), '--fill'], {
        cwd: ctx.root,
        env: { ...process.env, TW_API_CACHE: ctx.cacheDir },
        log: setupLog
      });
      if (filled.status !== 0) return;
    }

    const runs = async (times, once) => {
      for (let index = 0; index < times; index += 1) await once(index);
    };

    if (ctx.activeProbes.includes('unlock')) {
      const unlockLog = log('unlock');
      await runs(ctx.repeatCount('unlock'), async index => {
        const screen = await annotate(
          ctx,
          await maestroProfiled(ctx, version, 'maestro/perf-unlock-screen.yaml', unlockLog, slot(`unlock-${index + 1}-screen`))
        );
        const wallet = await annotate(
          ctx,
          await maestroProfiled(ctx, version, 'maestro/perf-unlock-wallet.yaml', unlockLog, slot(`unlock-${index + 1}-wallet`))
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
        ctx,
        await maestroProfiled(ctx, version, 'maestro/perf-tokens-open.yaml', tokensLog, slot(`tokens-${index + 1}-open`))
      );
      const tokensScroll = await finishScroll(
        ctx,
        version,
        'maestro/perf-tokens-scroll.yaml',
        tokensLog,
        `tokens-${index + 1}-scroll`,
        TOKEN_EDGES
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
        ctx,
        await maestroProfiled(ctx, version, 'maestro/perf-nfts-open.yaml', nftsLog, slot(`nfts-${index + 1}-open`))
      );
      const nftsDown = await finishScroll(
        ctx,
        version,
        'maestro/perf-nfts-scroll-down.yaml',
        nftsLog,
        `nfts-${index + 1}-scroll-down`,
        COLLECTIBLE_END
      );
      const nftsUp =
        nftsDown.status === 0
          ? await finishScroll(
              ctx,
              version,
              'maestro/perf-nfts-scroll-up.yaml',
              nftsLog,
              `nfts-${index + 1}-scroll-up`,
              COLLECTIBLE_START
            )
          : null;
      const scrollFreezes = [nftsDown.freezes, nftsUp?.freezes].filter(value => value != null);
      const scrollFreezeMs = [nftsDown.freezeMs, nftsUp?.freezeMs].filter(value => value != null);
      resultLine(nftsLog, {
        probe: 'nfts',
        openMs: nftsOpen.ms,
        scrollMs: nftsDown.ms + (nftsUp?.ms ?? 0),
        openFreezes: nftsOpen.freezes,
        openFreezeMs: nftsOpen.freezeMs,
        scrollFreezes: scrollFreezes.length ? scrollFreezes.reduce((sum, value) => sum + value, 0) : null,
        scrollFreezeMs: scrollFreezeMs.length ? Math.max(...scrollFreezeMs) : null,
        reached: nftsOpen.status === 0,
        ok: nftsOpen.status === 0 && nftsDown.status === 0 && nftsUp?.status === 0
      });
      return nftsOpen.status === 0 && nftsDown.status === 0 && nftsUp?.status === 0;
    };

    if (ctx.flowName === 'network') {
      const networkLog = log('network');
      await runs(ctx.repeatCount('network'), async index => {
        const before = readStats(ctx);
        const tokensOk = await runTokens(index);
        const nftsOk = await runNfts(index);
        const after = readStats(ctx);
        resultLine(networkLog, {
          probe: 'network',
          hits: after.hits - before.hits,
          recorded: after.recorded - before.recorded,
          throttled: after.throttled - before.throttled,
          ok: tokensOk && nftsOk
        });
      });
    } else {
      const before = ctx.activeProbes.includes('network') ? readStats(ctx) : null;
      if (ctx.activeProbes.includes('tokens')) await runs(ctx.repeatCount('tokens'), runTokens);
      if (ctx.activeProbes.includes('nfts')) await runs(ctx.repeatCount('nfts'), runNfts);
      if (before) {
        const after = readStats(ctx);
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
      await runs(ctx.repeatCount(probe), async index => {
        const result = await annotate(
          ctx,
          await maestroProfiled(ctx, version, flow, probeLog, slot(`${probe}-${index + 1}`))
        );
        resultLine(probeLog, {
          probe,
          freezes: result.freezes,
          freezeMs: result.freezeMs,
          ok: result.status === 0
        });
      });
    };

    if (ctx.activeProbes.includes('send')) {
      const sendLog = log('send');
      await runs(ctx.repeatCount('send'), async index => {
        // Send is disabled on the watch-only account. Measure it from Account 1, then return.
        const onHdAccount = await maestro(ctx, 'maestro/perf-select-account.yaml', sendLog, undefined, {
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
          ctx,
          await maestroProfiled(ctx, version, 'maestro/perf-send.yaml', sendLog, slot(`send-${index + 1}`))
        );
        const backToWhale = await maestro(ctx, 'maestro/perf-select-account.yaml', sendLog, undefined, {
          ACCOUNT_QUERY: ctx.profile.name
        });
        resultLine(sendLog, {
          probe: 'send',
          freezes: result.freezes,
          freezeMs: result.freezeMs,
          ok: result.status === 0 && backToWhale.status === 0
        });
      });
    }
    if (ctx.activeProbes.includes('activity')) await runCounted('activity', 'maestro/perf-activity.yaml');
    if (ctx.activeProbes.includes('assets')) {
      const assetsLog = log('assets');
      await runs(ctx.repeatCount('assets'), async index => {
        const opened = await annotate(
          ctx,
          await maestroProfiled(
            ctx,
            version,
            'maestro/perf-manage-collectibles.yaml',
            assetsLog,
            slot(`manage-collectibles-${index + 1}-open`)
          )
        );
        const assetsDown =
          opened.status === 0
            ? await finishScroll(
                ctx,
                version,
                'maestro/perf-manage-collectibles-scroll-down.yaml',
                assetsLog,
                `manage-collectibles-${index + 1}-scroll-down`,
                MANAGE_COLLECTIBLE_END
              )
            : null;
        const assetsUp =
          assetsDown?.status === 0
            ? await finishScroll(
                ctx,
                version,
                'maestro/perf-manage-collectibles-scroll-up.yaml',
                assetsLog,
                `manage-collectibles-${index + 1}-scroll-up`,
                MANAGE_COLLECTIBLE_START
              )
            : null;
        const freezes = [opened.freezes, assetsDown?.freezes, assetsUp?.freezes].filter(value => value != null);
        const freezeMs = [opened.freezeMs, assetsDown?.freezeMs, assetsUp?.freezeMs].filter(value => value != null);
        resultLine(assetsLog, {
          probe: 'assets',
          freezes: freezes.length ? freezes.reduce((sum, value) => sum + value, 0) : null,
          freezeMs: freezeMs.length ? Math.max(...freezeMs) : null,
          ok: opened.status === 0 && assetsDown?.status === 0 && assetsUp?.status === 0
        });
      });
    }
    if (ctx.activeProbes.includes('collectible')) await runCounted('collectible', 'maestro/perf-collectible.yaml');

    if (ctx.activeProbes.includes('buy')) {
      const buyLog = log('buy');
      await runs(ctx.repeatCount('buy'), async index => {
        const onHdAccount = await maestro(ctx, 'maestro/perf-select-account.yaml', buyLog, undefined, {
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
          ctx,
          await maestroProfiled(ctx, version, 'maestro/perf-buy-crypto.yaml', buyLog, slot(`buy-${index + 1}-crypto`))
        );
        const card = await annotate(
          ctx,
          await maestroProfiled(ctx, version, 'maestro/perf-buy-card.yaml', buyLog, slot(`buy-${index + 1}-card`))
        );
        await maestro(ctx, 'maestro/perf-select-account.yaml', buyLog, undefined, { ACCOUNT_QUERY: ctx.profile.name });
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

    if (ctx.activeProbes.includes('jank')) {
      const jankLog = log('jank');
      await runs(ctx.repeatCount('jank'), async index => {
        const jankSlot = slot(`jank-${index + 1}`);
        const jankStarted = Date.now();
        const traced = await annotate(ctx, await maestro(ctx, 'maestro/perf-jank.yaml', jankLog, jankSlot));
        // The jank flow relaunches and starts sampling itself. The stop link is sent here.
        await maestro(ctx, 'maestro/hermes-stop.yaml', jankLog);
        await collectHermes(ctx, version, path.join(jankSlot, 'hermes'), jankStarted);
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
    await collectCrashes(ctx, version, startedAt);
  }
};

export const measureVersion = async (ctx, version) => {
  for (let attempt = 0; attempt <= DRIVER_RESTARTS; attempt += 1) {
    ctx.walletImported = false;
    try {
      await measureOnce(ctx, version);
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
