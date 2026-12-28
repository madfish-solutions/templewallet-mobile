import { HttpResponseError } from '@taquito/http-utils';
import {
  BlockHeaderResponse,
  EntrypointsResponse,
  ForgeOperationsParams,
  PreapplyParams,
  RpcClient,
  RPCOptions,
  RPCRunCodeParam,
  RPCRunScriptViewParam,
  RPCRunViewParam,
  RPCSimulateOperationParam,
  SaplingDiffResponse
} from '@taquito/rpc';
import { TezosOperationError } from '@taquito/taquito';
import { uniq } from 'lodash-es';
import memoize from 'memoizee';

import { isDefined } from '../is-defined';

import { FastRpcClient, getFastRpcClient } from './fast-rpc';
import {
  DEFAULT_HEAD_STALE_THRESHOLD_MS,
  DEFAULT_PREFERRED_NODE_RECHECK_MS,
  DEFAULT_STALE_RPC_COOLDOWN_MS,
  isHeadNewerBy,
  isHeadStaleByClock
} from './head-freshness';
import { FALLBACK_TEZOS_RPC_LIST, TEMPLE_RPC } from './rpc-list';

interface HeadSample {
  level: number;
  timestampMs: number;
  fetchedAt: number;
  /** Present when this sample came from `/chains/main/blocks/head/header`, so the body can be reused. */
  header?: BlockHeaderResponse;
}

interface NodeHealth {
  head?: HeadSample;
}

export interface FallbackRpcClientOptions {
  /** Current head older than this by the device clock starts a search. Default is 2.5 minutes. */
  staleThresholdMs?: number;
  /** After no other head is newer, wait this long before asking the other nodes again. */
  cooldownMs?: number;
  /** While a backup is in use, how often to check whether index 0 has caught up. */
  preferredRecheckMs?: number;
  /**
   * How often the current head is re-checked. Defaults to {@link FastRpcClient.refreshInterval},
   * the cadence already used to refresh the head hash.
   */
  healthCheckIntervalMs?: number;
  now?: () => number;
  fetchHead?: (client: FastRpcClient) => Promise<BlockHeaderResponse>;
  /** Test seam. Production builds one {@link FastRpcClient} per URL. */
  clients?: FastRpcClient[];
}

const DEFAULT_HEALTH_CHECK_INTERVAL_MS = 10_000;

/**
 * Tries FastRpcClient instances in order until one succeeds.
 *
 * The node in use is left only when its head is older than the threshold by the device
 * clock and another node, asked one by one, has a head more than that threshold newer.
 * If none does, this client stays and does not ask again until the cooldown passes.
 * A failed search never throws. While a backup is in use, index 0 is checked about
 * every five minutes and is restored once its head has caught up to the clock.
 *
 * The current head is checked on the head-refresh cadence (before the RPC, once that
 * cadence is due), including before an operation is built. Header reads that already
 * fetched the head are reused instead of probing again.
 */
export class FallbackRpcClient extends RpcClient {
  private readonly clients: FastRpcClient[];
  private readonly nodes: NodeHealth[];
  private readonly staleThresholdMs: number;
  private readonly cooldownMs: number;
  private readonly preferredRecheckMs: number;
  private readonly healthCheckIntervalMs: number;
  private readonly now: () => number;
  private readonly fetchHead: (client: FastRpcClient) => Promise<BlockHeaderResponse>;
  private preferredIndex = 0;
  /** Epoch ms. Other nodes are not probed for a newer head until this time. */
  private searchAgainAt = 0;
  /** Epoch ms of the last time index 0 was checked while a backup was in use. */
  private lastPreferredCheckAt = 0;
  private lastHealthCheckAt = 0;
  private healthCheckPromise: Promise<void> | undefined;

  constructor(urls: string[], options: FallbackRpcClientOptions = {}) {
    super(urls[0]);
    this.clients = options.clients ?? urls.map(url => getFastRpcClient(url));
    this.nodes = this.clients.map(() => ({}));
    this.staleThresholdMs = options.staleThresholdMs ?? DEFAULT_HEAD_STALE_THRESHOLD_MS;
    this.cooldownMs = options.cooldownMs ?? DEFAULT_STALE_RPC_COOLDOWN_MS;
    this.preferredRecheckMs = options.preferredRecheckMs ?? DEFAULT_PREFERRED_NODE_RECHECK_MS;
    this.now = options.now ?? (() => Date.now());
    this.fetchHead = options.fetchHead ?? (client => client.getHeadHeader());
    this.healthCheckIntervalMs =
      options.healthCheckIntervalMs ?? this.clients[0]?.refreshInterval ?? DEFAULT_HEALTH_CHECK_INTERVAL_MS;
  }

  private async callWithFallback<T>(
    method: (client: FastRpcClient, index: number) => Promise<T>,
    skipHealthCheck = false
  ): Promise<T> {
    if (!skipHealthCheck) {
      await this.refreshHealth();
    }

    const total = this.clients.length;
    if (total === 0) {
      throw new Error('FallbackRpcClient: no RPCs available');
    }

    const start = this.preferredIndex % total;
    const candidates = Array.from({ length: total }, (_value, offset) => (start + offset) % total);

    for (let i = 0; i < candidates.length; i++) {
      const idx = candidates[i];
      const client = this.clients[idx];
      try {
        const result = await method(client, idx);
        if (isHtmlResponse(result)) {
          const htmlError = new Error('Http error: unknown html response. Change RPC and try again');
          if (!shouldFallbackToNext(htmlError) || i === candidates.length - 1) {
            throw htmlError;
          }
          continue;
        }

        this.prefer(idx);

        return result;
      } catch (err) {
        if (!shouldFallbackToNext(err) || i === candidates.length - 1) {
          throw err;
        }
      }
    }

    throw new Error('FallbackRpcClient: no RPCs available');
  }

  private refreshHealth(): Promise<void> {
    if (this.healthCheckPromise) {
      return this.healthCheckPromise;
    }

    const now = this.now();
    if (this.lastHealthCheckAt !== 0 && now - this.lastHealthCheckAt < this.healthCheckIntervalMs) {
      return Promise.resolve();
    }

    const run = this.evaluateHealth(now).finally(() => {
      this.healthCheckPromise = undefined;
    });
    this.healthCheckPromise = run;

    return run;
  }

  private async evaluateHealth(startedAt: number): Promise<void> {
    await this.restorePreferredNode(startedAt);

    const current = this.preferredIndex;
    const head = await this.loadCurrentHead(current, startedAt);
    if (!head || !isHeadStaleByClock(head.timestampMs, startedAt, this.staleThresholdMs)) {
      if (head) {
        this.searchAgainAt = 0;
      }
      this.lastHealthCheckAt = this.now();

      return;
    }

    if (startedAt < this.searchAgainAt) {
      this.lastHealthCheckAt = this.now();

      return;
    }

    const switched = await this.switchToNewerHead(current, head.timestampMs, startedAt);
    if (!switched) {
      this.searchAgainAt = startedAt + this.cooldownMs;
    }

    this.lastHealthCheckAt = this.now();
  }

  /** While a backup is in use, return to index 0 once its head is no longer behind the clock. */
  private async restorePreferredNode(now: number) {
    if (this.preferredIndex === 0 || now - this.lastPreferredCheckAt < this.preferredRecheckMs) {
      return;
    }

    this.lastPreferredCheckAt = now;
    const preferred = await this.probeHead(0, now);
    if (preferred && !isHeadStaleByClock(preferred.timestampMs, now, this.staleThresholdMs)) {
      this.preferredIndex = 0;
    }
  }

  private async switchToNewerHead(current: number, currentTimestampMs: number, now: number) {
    const total = this.clients.length;

    for (let step = 1; step < total; step++) {
      const index = (current + step) % total;
      const head = await this.probeHead(index, now);
      if (!head || !isHeadNewerBy(head.timestampMs, currentTimestampMs, this.staleThresholdMs)) {
        continue;
      }

      this.prefer(index);

      return true;
    }

    return false;
  }

  private async loadCurrentHead(index: number, now: number): Promise<HeadSample | undefined> {
    const sample = this.nodes[index]?.head;
    if (sample && now - sample.fetchedAt < this.healthCheckIntervalMs) {
      return sample;
    }

    return this.probeHead(index, now);
  }

  private async probeHead(index: number, now: number): Promise<HeadSample | undefined> {
    const client = this.clients[index];
    if (!client) {
      return undefined;
    }

    try {
      const header = await this.fetchHead(client);
      if (!isBlockHeader(header)) {
        return undefined;
      }

      return this.rememberHeader(index, header, now);
    } catch {
      return undefined;
    }
  }

  /** Move to `index`. Leaving index 0 starts the timer for checking it again. */
  private prefer(index: number) {
    if (index === this.preferredIndex) {
      return;
    }

    if (this.preferredIndex === 0) {
      this.lastPreferredCheckAt = this.now();
    }

    this.preferredIndex = index;
  }

  private rememberHeader(index: number, header: BlockHeaderResponse, fetchedAt = this.now()): HeadSample | undefined {
    const timestampMs = readTimestampMs(header.timestamp);
    if (!Number.isFinite(timestampMs) || !Number.isFinite(header.level)) {
      return undefined;
    }

    const sample: HeadSample = { level: header.level, timestampMs, fetchedAt, header };
    const node = this.nodes[index];
    if (node) {
      node.head = sample;
    }

    // The header already includes the head hash. Pin the client so the next read does not fetch it again.
    this.clients[index]?.adoptHeader(header);

    return sample;
  }

  /** Record a head that an ordinary block read already paid for, so the next check can skip the probe. */
  private rememberObservedHead(
    index: number,
    level: number,
    timestamp: string | Date,
    newHeader?: BlockHeaderResponse
  ) {
    const timestampMs = readTimestampMs(timestamp);
    if (!Number.isFinite(timestampMs) || !Number.isFinite(level)) {
      return;
    }

    const node = this.nodes[index];
    if (!node) {
      return;
    }

    const previous = node.head;
    if (previous && previous.level > level && this.now() - previous.fetchedAt < this.healthCheckIntervalMs) {
      return;
    }

    const previousHeader = previous?.header;
    const header = previousHeader?.hash === newHeader?.hash ? previousHeader : undefined;

    node.head = { level, timestampMs, fetchedAt: this.now(), header };
    if (newHeader) {
      this.clients[index]?.adoptHeader(newHeader);
    }
  }

  private reusableHeader(index: number): BlockHeaderResponse | undefined {
    const sample = this.nodes[index]?.head;
    if (!sample?.header) {
      return undefined;
    }

    if (this.now() - sample.fetchedAt >= this.healthCheckIntervalMs) {
      return undefined;
    }

    return sample.header;
  }

  getRpcUrl() {
    const total = this.clients.length;
    const idx = this.preferredIndex % total;

    return this.clients[idx].getRpcUrl();
  }

  async getChainId() {
    return this.callWithFallback(client => client.getChainId());
  }

  async getBlockHash(opts?: RPCOptions) {
    if (!isExactHead(opts?.block)) {
      return this.callWithFallback(client => client.getBlockHash(opts));
    }

    await this.refreshHealth();

    return this.callWithFallback(async (client, index) => {
      const header = this.reusableHeader(index);
      if (header) {
        client.adoptHeader(header);

        return header.hash;
      }

      return client.getBlockHash(opts);
    }, true);
  }

  async getBalance(address: string, opts?: RPCOptions) {
    return this.callWithFallback(client => client.getBalance(address, opts));
  }

  async getLiveBlocks(opts?: RPCOptions) {
    return this.callWithFallback(client => client.getLiveBlocks(opts));
  }

  async getStorage(address: string, opts?: RPCOptions) {
    return this.callWithFallback(client => client.getStorage(address, opts));
  }

  async getScript(address: string, opts?: RPCOptions) {
    return this.callWithFallback(client => client.getScript(address, opts));
  }

  async getContract(address: string, opts?: RPCOptions) {
    return this.callWithFallback(client => client.getContract(address, opts));
  }

  async getProtocols(opts?: RPCOptions) {
    return this.callWithFallback(client => client.getProtocols(opts));
  }

  async getEntrypoints(contract: string, opts?: RPCOptions): Promise<EntrypointsResponse> {
    return this.callWithFallback(client => client.getEntrypoints(contract, opts));
  }

  async getManagerKey(address: string, opts?: RPCOptions) {
    return this.callWithFallback(client => client.getManagerKey(address, opts));
  }

  async getDelegate(address: string, opts?: RPCOptions) {
    return this.callWithFallback(client => client.getDelegate(address, opts));
  }

  async getFullBalance(address: string, opts?: RPCOptions) {
    return this.callWithFallback(client => client.getFullBalance(address, opts));
  }

  async getStakedBalance(address: string, opts?: RPCOptions) {
    return this.callWithFallback(client => client.getStakedBalance(address, opts));
  }

  async getUnstakeRequests(address: string, opts?: RPCOptions) {
    return this.callWithFallback(client => client.getUnstakeRequests(address, opts));
  }

  async getUnstakedFrozenBalance(address: string, opts?: RPCOptions) {
    return this.callWithFallback(client => client.getUnstakedFrozenBalance(address, opts));
  }

  async getUnstakedFinalizableBalance(address: string, opts?: RPCOptions) {
    return this.callWithFallback(client => client.getUnstakedFinalizableBalance(address, opts));
  }

  async getBigMapExpr(id: string, expr: string, opts?: RPCOptions) {
    return this.callWithFallback(client => client.getBigMapExpr(id, expr, opts));
  }

  async getDelegates(address: string, opts?: RPCOptions) {
    return this.callWithFallback(client => client.getDelegates(address, opts));
  }

  async getConstants(opts?: RPCOptions) {
    return this.callWithFallback(client => client.getConstants(opts));
  }

  async getBlock(opts?: RPCOptions) {
    return this.callWithFallback(async (client, index) => {
      const block = await client.getBlock(opts);
      if (isExactHead(opts?.block)) {
        const { header, protocol, chain_id, hash } = block;
        // @ts-expect-error
        this.rememberObservedHead(index, header.level, header.timestamp, {
          ...header,
          protocol,
          chain_id,
          hash
        });
      }

      return block;
    });
  }

  async getBlockHeader(opts?: RPCOptions) {
    if (!isExactHead(opts?.block)) {
      return this.callWithFallback(client => client.getBlockHeader(opts));
    }

    await this.refreshHealth();

    return this.callWithFallback(async (client, index) => {
      const header = this.reusableHeader(index);
      if (header) {
        client.adoptHeader(header);

        return header;
      }

      const fetched = await client.getBlockHeader(opts);
      this.rememberHeader(index, fetched);

      return fetched;
    }, true);
  }

  async getSaplingDiffByContract(contract: string, options?: { block: string }): Promise<SaplingDiffResponse> {
    return this.callWithFallback(client => client.getSaplingDiffByContract(contract, options));
  }

  async getSaplingDiffById(id: string, options?: { block: string }): Promise<SaplingDiffResponse> {
    return this.callWithFallback(client => client.getSaplingDiffById(id, options));
  }

  async getBlockMetadata(opts?: RPCOptions) {
    return this.callWithFallback(client => client.getBlockMetadata(opts));
  }

  async simulateOperation(op: RPCSimulateOperationParam, opts?: RPCOptions) {
    return this.callWithFallback(client => client.simulateOperation(op, opts));
  }

  async preapplyOperations(ops: PreapplyParams, opts?: RPCOptions) {
    return this.callWithFallback(client => client.preapplyOperations(ops, opts));
  }

  async injectOperation(signedOpBytes: string) {
    return this.callWithFallback(client => client.injectOperation(signedOpBytes));
  }

  async forgeOperations(data: ForgeOperationsParams, opts?: RPCOptions) {
    return this.callWithFallback(client => client.forgeOperations(data, opts));
  }

  async runCode(code: RPCRunCodeParam, opts?: RPCOptions) {
    return this.callWithFallback(client => client.runCode(code, opts));
  }

  async runScriptView(param: RPCRunScriptViewParam, opts?: RPCOptions) {
    return this.callWithFallback(client => client.runScriptView(param, opts));
  }

  async runView(param: RPCRunViewParam, opts?: RPCOptions) {
    return this.callWithFallback(client => client.runView(param, opts));
  }
}

function isExactHead(block: string | undefined) {
  return !isDefined(block) || block === 'head';
}

function readTimestampMs(timestamp: string | Date) {
  return timestamp instanceof Date ? timestamp.getTime() : Date.parse(timestamp);
}

function isBlockHeader(value: unknown): value is BlockHeaderResponse {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  if (!('level' in value) || !('timestamp' in value) || !('hash' in value)) {
    return false;
  }

  const { level, timestamp, hash } = value;

  return (
    typeof level === 'number' &&
    typeof hash === 'string' &&
    (typeof timestamp === 'string' || timestamp instanceof Date)
  );
}

function isHtmlResponse(result: unknown) {
  if (typeof result !== 'string') {
    return false;
  }

  const normalized = result.trim().toLowerCase();

  return normalized.startsWith('<!doctype html') || normalized.startsWith('<html');
}

function shouldFallbackToNext(error: unknown): boolean {
  if (isCounterError(error)) {
    // Counter errors should NOT fallback - they indicate invalid operation data
    // that needs to be rebuilt with a fresh counter, not retried on another RPC
    return false;
  }

  if (isNonRetryableTezosError(error)) {
    // Known non-retryable Tezos operation errors should NOT fallback.
    // These indicate deterministic operation failures unrelated to the specific RPC node
    return false;
  }

  if (error instanceof HttpResponseError) {
    const status = error.status ?? 0;

    // Retry on rate limits, timeouts, server/unavailable, and not found
    return status === 404 || status === 408 || status === 429 || status >= 500;
  }

  // Network/transport errors -> fallback
  return true;
}

const COUNTER_ERROR_MESSAGES = ['counter_in_the_past', 'counter_in_the_future'];

function isCounterError(error: unknown): boolean {
  if (error instanceof HttpResponseError) {
    return COUNTER_ERROR_MESSAGES.some(m => error.message.includes(m));
  }

  return false;
}

const NON_RETRYABLE_TEZ_ERROR_ID_SUBSTRINGS = [
  'empty_implicit_contract',
  'empty_implicit_delegated_contract',
  'storage_exhausted',
  'gas_exhausted',
  'balance_too_low',
  'subtraction_underflow'
];

function includesKnownNonRetryableTezId(id: string): boolean {
  return NON_RETRYABLE_TEZ_ERROR_ID_SUBSTRINGS.some(substr => id.includes(substr));
}

function isNonRetryableTezosError(error: unknown): boolean {
  if (error instanceof TezosOperationError) {
    return error.errors.some(e => includesKnownNonRetryableTezId(e.id));
  }

  if (error instanceof HttpResponseError) {
    try {
      const parsed = JSON.parse(error.body);
      if (Array.isArray(parsed)) {
        return parsed.some(e => isDefined(e.id) && includesKnownNonRetryableTezId(e.id));
      }
    } catch {
      // ignore parse errors
    }
  }

  return false;
}

export const getFallbackRpcClient = memoize(
  (preferredRpcUrl = TEMPLE_RPC.url) => new FallbackRpcClient(uniq([preferredRpcUrl].concat(FALLBACK_TEZOS_RPC_LIST)))
);
