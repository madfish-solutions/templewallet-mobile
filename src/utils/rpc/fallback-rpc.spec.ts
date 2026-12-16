import { HttpResponseError, STATUS_CODE } from '@taquito/http-utils';
import { BlockHeaderResponse, RPCSimulateOperationParam } from '@taquito/rpc';

import { FallbackRpcClient } from './fallback-rpc';
import { FastRpcClient } from './fast-rpc';

const URL_A = 'https://rpc-a.test';
const URL_B = 'https://rpc-b.test';
const INTERVAL_MS = 10_000;
const COOLDOWN_MS = 60_000;
const START = 1_700_000_000_000;

interface RpcStats {
  probes: number;
  balances: number;
  headers: number;
  blocks: number;
  simulates: number;
  adopted: string[];
}

interface NodeBehavior {
  level?: number;
  /** How far this head's timestamp sits behind `now`. Mutable via the returned `lags` map. */
  lagMs?: number;
  timestampMs?: (now: number) => number;
  probeFails?: boolean;
  balance?: () => Promise<string>;
  header?: () => Promise<BlockHeaderResponse>;
  simulate?: () => Promise<unknown>;
}

const makeHeader = (level: number, timestampMs: number, hash = `hash-${level}`): BlockHeaderResponse => ({
  protocol: 'Proto',
  chain_id: 'Net',
  hash,
  level,
  proto: 1,
  predecessor: 'pred',
  timestamp: new Date(timestampMs).toISOString(),
  validation_pass: 4,
  operations_hash: 'ops',
  fitness: ['01'],
  context: 'ctx',
  content: {
    command: 'activate',
    hash: 'content',
    fitness: ['01'],
    protocol_parameters: '00'
  },
  proof_of_work_nonce: 'nonce',
  signature: 'sig'
});

const createHarness = (behavior?: Partial<Record<string, NodeBehavior>>) => {
  let now = START;
  const events: string[] = [];
  const levels: Record<string, number> = {
    [URL_A]: behavior?.[URL_A]?.level ?? 1_000,
    [URL_B]: behavior?.[URL_B]?.level ?? 1_000
  };
  const lags: Record<string, number> = {
    [URL_A]: behavior?.[URL_A]?.lagMs ?? 0,
    [URL_B]: behavior?.[URL_B]?.lagMs ?? 0
  };
  const stats = new Map<string, RpcStats>();

  const clients = [URL_A, URL_B].map(url => {
    const row: RpcStats = { probes: 0, balances: 0, headers: 0, blocks: 0, simulates: 0, adopted: [] };
    stats.set(url, row);

    const client = {
      getRpcUrl: () => url,
      refreshInterval: INTERVAL_MS,
      adoptHeadHash: (hash: string) => {
        row.adopted.push(hash);
      },
      getBalance: async () => {
        row.balances += 1;
        events.push(`balance:${url}`);
        const custom = behavior?.[url]?.balance;
        if (custom) {
          return custom();
        }

        return '1';
      },
      getBlockHeader: async () => {
        row.headers += 1;
        events.push(`header:${url}`);
        const custom = behavior?.[url]?.header;
        if (custom) {
          return custom();
        }

        return makeHeader(levels[url], now);
      },
      getBlock: async () => {
        row.blocks += 1;

        return {
          hash: `block-${levels[url]}`,
          header: { level: levels[url], timestamp: new Date(now).toISOString() }
        };
      },
      simulateOperation: async () => {
        row.simulates += 1;
        events.push(`simulate:${url}`);
        const custom = behavior?.[url]?.simulate;
        if (custom) {
          return custom();
        }

        return [];
      }
    };

    return client as unknown as FastRpcClient;
  });

  const rpc = new FallbackRpcClient([URL_A, URL_B], {
    now: () => now,
    healthCheckIntervalMs: INTERVAL_MS,
    cooldownMs: COOLDOWN_MS,
    clients,
    fetchHead: async client => {
      const url = client.getRpcUrl();
      const row = stats.get(url);
      if (row) {
        row.probes += 1;
      }
      events.push(`probe:${url}`);

      if (behavior?.[url]?.probeFails) {
        throw new Error(`probe failed ${url}`);
      }

      const timestampMs = behavior?.[url]?.timestampMs?.(now) ?? now - (lags[url] ?? 0);

      return makeHeader(levels[url] ?? 0, timestampMs);
    }
  });

  return {
    rpc,
    stats,
    events,
    levels,
    lags,
    advance: (ms: number) => {
      now += ms;
    }
  };
};

const row = (stats: Map<string, RpcStats>, url: string) => {
  const found = stats.get(url);
  if (!found) {
    throw new Error(`Missing stats for ${url}`);
  }

  return found;
};

describe('FallbackRpcClient head freshness', () => {
  it('switches to the next node when its block timestamp is behind the leading head', async () => {
    const { rpc, stats } = createHarness({
      [URL_A]: { level: 100, lagMs: 151_000 },
      [URL_B]: { level: 200 }
    });

    await rpc.getBalance('tz1');

    expect(row(stats, URL_A).balances).toBe(0);
    expect(row(stats, URL_B).balances).toBe(1);
    expect(rpc.getRpcUrl()).toBe(URL_B);
  });

  it('keeps a stale node out until a later check passes, not the next successful response', async () => {
    const { rpc, stats, levels, lags, advance } = createHarness({
      [URL_A]: { level: 100, lagMs: 151_000 },
      [URL_B]: { level: 200 }
    });

    await rpc.getBalance('tz1');
    levels[URL_A] = 200;
    lags[URL_A] = 0;
    advance(INTERVAL_MS);

    await rpc.getBalance('tz1');

    expect(row(stats, URL_A).probes).toBe(1);
    expect(row(stats, URL_A).balances).toBe(0);
    expect(row(stats, URL_B).balances).toBe(2);
    expect(rpc.getRpcUrl()).toBe(URL_B);

    advance(COOLDOWN_MS - INTERVAL_MS);
    await rpc.getBalance('tz1');

    expect(row(stats, URL_A).probes).toBe(2);
    expect(row(stats, URL_A).balances).toBe(1);
    expect(rpc.getRpcUrl()).toBe(URL_A);
  });

  it('does not call a cooling node when the active node fails', async () => {
    const { rpc, stats } = createHarness({
      [URL_A]: { level: 100, lagMs: 151_000 },
      [URL_B]: {
        level: 200,
        balance: async () => {
          throw new Error('socket hang up');
        }
      }
    });

    await expect(rpc.getBalance('tz1')).rejects.toThrow('socket hang up');
    expect(row(stats, URL_A).balances).toBe(0);
    expect(row(stats, URL_B).balances).toBe(1);
  });

  it('does not restore a node that is still behind after the cooldown', async () => {
    const { rpc, stats, advance } = createHarness({
      [URL_A]: { level: 100, lagMs: 151_000 },
      [URL_B]: { level: 200 }
    });

    await rpc.getBalance('tz1');
    advance(COOLDOWN_MS);
    await rpc.getBalance('tz1');

    expect(row(stats, URL_A).probes).toBe(2);
    expect(row(stats, URL_A).balances).toBe(0);
    expect(rpc.getRpcUrl()).toBe(URL_B);
  });

  it('keeps the highest-level head when a lower level reports a later timestamp', async () => {
    const tenMinutes = 10 * 60_000;
    const { rpc, stats, advance } = createHarness({
      [URL_A]: { level: 100 },
      [URL_B]: { level: 200, timestampMs: current => current - tenMinutes }
    });

    await rpc.getBalance('tz1');
    expect(rpc.getRpcUrl()).toBe(URL_B);

    advance(INTERVAL_MS);
    await rpc.getBalance('tz1');

    expect(row(stats, URL_B).balances).toBe(2);
    expect(rpc.getRpcUrl()).toBe(URL_B);
  });

  it('uses the head timestamp when no other node can be compared', async () => {
    const fresh = createHarness({
      [URL_B]: { probeFails: true }
    });

    await expect(fresh.rpc.getBalance('tz1')).resolves.toBe('1');
    expect(row(fresh.stats, URL_A).balances).toBe(1);

    const stale = createHarness({
      [URL_A]: { timestampMs: current => current - 151_000 },
      [URL_B]: {
        probeFails: true,
        balance: async () => {
          throw new Error('down');
        }
      }
    });

    await expect(stale.rpc.getBalance('tz1')).rejects.toThrow('down');
    expect(row(stale.stats, URL_A).balances).toBe(0);
    expect(row(stale.stats, URL_B).balances).toBe(1);
  });

  it('rejects a lone node whose head timestamp is past the threshold', async () => {
    const client = {
      getRpcUrl: () => URL_A,
      refreshInterval: INTERVAL_MS,
      adoptHeadHash: () => undefined,
      getBalance: async () => '1'
    } as unknown as FastRpcClient;
    const rpc = new FallbackRpcClient([URL_A], {
      now: () => START,
      healthCheckIntervalMs: INTERVAL_MS,
      cooldownMs: COOLDOWN_MS,
      clients: [client],
      fetchHead: async () => makeHeader(500, START - 151_000)
    });

    await expect(rpc.getBalance('tz1')).rejects.toThrow('no healthy RPCs available');
  });

  it('reuses a probed head header instead of requesting it again', async () => {
    const { rpc, stats, events, advance } = createHarness();

    const header = await rpc.getBlockHeader();

    expect(header.level).toBe(1_000);
    expect(header.hash).toBe('hash-1000');
    expect(row(stats, URL_A).probes).toBe(1);
    expect(row(stats, URL_A).headers).toBe(0);
    expect(row(stats, URL_A).adopted).toEqual(['hash-1000', 'hash-1000']);
    expect(events).not.toContain(`header:${URL_A}`);

    advance(INTERVAL_MS - 1);
    await rpc.getBlockHeader();

    expect(row(stats, URL_A).probes).toBe(1);
    expect(row(stats, URL_B).probes).toBe(1);
  });

  it('reuses a head observed by getBlock for the next freshness check', async () => {
    const { rpc, stats, advance } = createHarness();

    await rpc.getBalance('tz1');
    advance(INTERVAL_MS / 2);
    await rpc.getBlock();
    advance(INTERVAL_MS / 2);
    await rpc.getBalance('tz1');

    expect(row(stats, URL_A).blocks).toBe(1);
    expect(row(stats, URL_A).probes).toBe(1);
    expect(row(stats, URL_B).probes).toBe(2);
  });

  it('checks freshness before building an operation and before reading the branch', async () => {
    const behind = createHarness({
      [URL_A]: { level: 100, lagMs: 151_000 },
      [URL_B]: { level: 200 }
    });

    await behind.rpc.simulateOperation({} as RPCSimulateOperationParam);

    const simulateAt = behind.events.indexOf(`simulate:${URL_B}`);
    expect(simulateAt).toBeGreaterThan(behind.events.indexOf(`probe:${URL_B}`));
    expect(row(behind.stats, URL_A).simulates).toBe(0);
    expect(behind.rpc.getRpcUrl()).toBe(URL_B);

    const branch = createHarness();
    const header = await branch.rpc.getBlockHeader({ block: 'head~2' });

    expect(header.level).toBe(1_000);
    expect(branch.events.indexOf(`header:${URL_A}`)).toBeGreaterThan(branch.events.indexOf(`probe:${URL_A}`));
    expect(branch.events.indexOf(`header:${URL_A}`)).toBeGreaterThan(branch.events.indexOf(`probe:${URL_B}`));
  });

  it('still falls back on an HTML body and still refuses counter errors', async () => {
    const html = createHarness({
      [URL_A]: {
        balance: async () => '<html><body>gateway</body></html>'
      }
    });

    await expect(html.rpc.getBalance('tz1')).resolves.toBe('1');
    expect(row(html.stats, URL_B).balances).toBe(1);

    const counter = createHarness({
      [URL_A]: {
        balance: async () => {
          throw new HttpResponseError('counter_in_the_past', STATUS_CODE.INTERNAL_SERVER_ERROR, 'error', '[]', URL_A);
        }
      }
    });

    await expect(counter.rpc.getBalance('tz1')).rejects.toThrow('counter_in_the_past');
    expect(row(counter.stats, URL_B).balances).toBe(0);
  });
});
