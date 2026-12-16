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
import { DEFAULT_HEAD_STALE_THRESHOLD_MS, DEFAULT_STALE_RPC_COOLDOWN_MS, judgeHeadFreshness } from './head-freshness';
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
  /** Epoch ms. While `now` is below this, the node is not probed and not used. */
  cooldownUntil: number;
  /**
   * Set only by a passing freshness check.
   * A successful application RPC must not turn this back on.
   */
  fresh: boolean;
}

export interface FallbackRpcClientOptions {
  /** Head older than this is stale. Default is 2.5 minutes. */
  staleThresholdMs?: number;
  /** How long a stale node stays out of rotation before it is checked again. */
  cooldownMs?: number;
  /**
   * How often freshness is re-checked. Defaults to {@link FastRpcClient.refreshInterval},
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
 * A node that answers is still unhealthy when its head is stale. With several heads,
 * timestamps are compared to the latest block at the highest level, and a lower level
 * with a later timestamp is not fresh. A single head is compared with the device clock.
 * A stale node stays out of rotation for a cooldown, and comes back only after a later
 * check passes. A successful RPC response does not restore it.
 *
 * The check runs on the head-refresh cadence (before the RPC, once that cadence is due),
 * including before an operation is built. Header reads that already fetched the head
 * are reused instead of probing again.
 */
export class FallbackRpcClient extends RpcClient {
  private readonly clients: FastRpcClient[];
  private readonly nodes: NodeHealth[];
  private readonly staleThresholdMs: number;
  private readonly cooldownMs: number;
  private readonly healthCheckIntervalMs: number;
  private readonly now: () => number;
  private readonly fetchHead: (client: FastRpcClient) => Promise<BlockHeaderResponse>;
  private preferredIndex = 0;
  private lastHealthCheckAt = 0;
  private healthCheckPromise: Promise<void> | undefined;

  constructor(urls: string[], options: FallbackRpcClientOptions = {}) {
    super(urls[0]);
    this.clients = options.clients ?? urls.map(url => getFastRpcClient(url));
    this.nodes = this.clients.map(() => ({ cooldownUntil: 0, fresh: true }));
    this.staleThresholdMs = options.staleThresholdMs ?? DEFAULT_HEAD_STALE_THRESHOLD_MS;
    this.cooldownMs = options.cooldownMs ?? DEFAULT_STALE_RPC_COOLDOWN_MS;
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
    const start = this.preferredIndex % total;
    const candidates: number[] = [];

    for (let i = 0; i < total; i++) {
      const idx = (start + i) % total;
      if (this.nodes[idx]?.fresh) {
        candidates.push(idx);
      }
    }

    if (candidates.length === 0) {
      throw new Error('FallbackRpcClient: no healthy RPCs available');
    }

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

        // A good response does not clear a staleness cooldown. Only a passing check does.
        if (this.nodes[idx]?.fresh) {
          this.preferredIndex = idx;
        }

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
    const loaded = await Promise.all(this.nodes.map((_node, index) => this.loadHead(index, startedAt)));
    // Cooldown nodes are not probed, but their last head still counts so a lone live node
    // is compared with peers instead of the device clock.
    const observations = this.nodes.flatMap((node, index) => {
      const head = loaded[index] ?? (startedAt < node.cooldownUntil ? node.head : undefined);
      if (!head) {
        return [];
      }

      return [{ index, level: head.level, timestampMs: head.timestampMs }];
    });
    const probed = new Set(loaded.flatMap((head, index) => (head ? [index] : [])));
    const verdicts = judgeHeadFreshness(observations, startedAt, this.staleThresholdMs);

    for (const verdict of verdicts) {
      if (!probed.has(verdict.index)) {
        continue;
      }

      const node = this.nodes[verdict.index];
      if (!node) {
        continue;
      }

      if (verdict.fresh) {
        node.fresh = true;
        node.cooldownUntil = 0;
      } else {
        node.fresh = false;
        node.cooldownUntil = startedAt + this.cooldownMs;
      }
    }

    this.promotePreferred();
    this.lastHealthCheckAt = this.now();
  }

  private async loadHead(index: number, now: number): Promise<HeadSample | undefined> {
    const node = this.nodes[index];
    if (!node || now < node.cooldownUntil) {
      return undefined;
    }

    if (node.head && now - node.head.fetchedAt < this.healthCheckIntervalMs) {
      return node.head;
    }

    try {
      const header = await this.fetchHead(this.clients[index]);
      if (!isBlockHeader(header)) {
        return undefined;
      }

      return this.rememberHeader(index, header, now);
    } catch {
      return undefined;
    }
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
    this.clients[index]?.adoptHeadHash(header.hash);

    return sample;
  }

  /** Record a head that an ordinary block read already paid for, so the next check can skip the probe. */
  private rememberObservedHead(index: number, level: number, timestamp: string | Date, hash?: string) {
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
    const header =
      previousHeader && (previousHeader.hash === hash || previousHeader.level === level) ? previousHeader : undefined;

    node.head = { level, timestampMs, fetchedAt: this.now(), header };
    if (hash) {
      this.clients[index]?.adoptHeadHash(hash);
    }
  }

  private reusableHeader(index: number): BlockHeaderResponse | undefined {
    const node = this.nodes[index];
    const sample = node?.head;
    if (!node?.fresh || !sample?.header) {
      return undefined;
    }

    if (this.now() - sample.fetchedAt >= this.healthCheckIntervalMs) {
      return undefined;
    }

    return sample.header;
  }

  /** Prefer the caller's RPC (index 0) once it is fresh again. */
  private promotePreferred() {
    if (this.nodes[0]?.fresh) {
      this.preferredIndex = 0;

      return;
    }

    if (this.nodes[this.preferredIndex]?.fresh) {
      return;
    }

    const next = this.nodes.findIndex(node => node.fresh);
    if (next >= 0) {
      this.preferredIndex = next;
    }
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
        client.adoptHeadHash(header.hash);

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
        this.rememberObservedHead(index, block.header.level, block.header.timestamp, block.hash);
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
        client.adoptHeadHash(header.hash);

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
