import {
  createEngine,
  contracts,
  AssetDefinition,
  mainnetNetworkConstants,
  mainnetTokens,
  Storage,
  StorageKey,
  StorageKeyReturnType
} from '@temple-wallet/youves-sdk';
import memoize from 'memoizee';

import { Account } from 'src/interfaces/account.interfaces';
import { getAccountForTezos } from 'src/utils/account.utils';
import { createReadOnlyTezosToolkit } from 'src/utils/rpc/tezos-toolkit.utils';

import { INDEXER_CONFIG } from './constants';
import { YouvesTokensEnum } from './enums';

const youvesTokensIds: string[] = [YouvesTokensEnum.UBTC, YouvesTokensEnum.UUSD];

export const youvesTokensRecord = Object.values(contracts.mainnet)
  .filter(token => youvesTokensIds.includes(token.id))
  .reduce(
    (acc: Record<string, AssetDefinition>, token) => ({
      ...acc,
      [token.id]: token
    }),
    {}
  );

class MemoryStorage implements Storage {
  /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
  public storage: Map<string, any>;

  constructor() {
    this.storage = new Map();
  }
  public async set<K extends StorageKey>(key: K, value: StorageKeyReturnType[K]): Promise<void> {
    this.storage.set(key, value);
  }
  public async get<K extends StorageKey>(key: K): Promise<StorageKeyReturnType[K]> {
    return this.storage.get(key);
  }
  public async delete<K extends StorageKey>(key: K): Promise<void> {
    this.storage.delete(key);
  }
  public async clear() {
    this.storage.clear();
  }
}

const getCreateEngineCacheKey = (token: AssetDefinition, account?: Account) => [token.id, account?.id].join('_');

export const createEngineMemoized = memoize(
  (token: AssetDefinition, account?: Account) => {
    const tezosAccount = account ? getAccountForTezos(account) : null;

    return createEngine({
      tezos: createReadOnlyTezosToolkit(tezosAccount),
      contracts: token,
      storage: new MemoryStorage(),
      indexerConfig: INDEXER_CONFIG,
      tokens: mainnetTokens,
      activeCollateral: contracts.mainnet[0].collateralOptions[0],
      networkConstants: mainnetNetworkConstants
    });
  },
  {
    normalizer: ([token, account]) => getCreateEngineCacheKey(token, account)
  }
);
