import { TezosToolkit } from '@taquito/taquito';

import { SIRS_TOKEN } from 'src/token/data/token-slugs';
import { getReadOnlyContract } from 'src/utils/rpc/contract.utils';
import { getBalance } from 'src/utils/token-balance.utils';

export const getLiquidityBakingStake = async (tezos: TezosToolkit, accountPkh: string): Promise<string | null> => {
  const sirsTokenContract = await getReadOnlyContract(SIRS_TOKEN.address, tezos);
  const depositAmountAtomic = await getBalance(sirsTokenContract, accountPkh, SIRS_TOKEN.id);

  return depositAmountAtomic.isZero() ? null : depositAmountAtomic.toFixed();
};
