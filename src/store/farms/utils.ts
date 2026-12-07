import { TezosToolkit } from '@taquito/taquito';

import { LiquidityBakingFarm } from 'src/apis/liquidity-baking/types';
import { UserStakeValueInterface } from 'src/interfaces/user-stake-value.interface';
import { getReadOnlyContract } from 'src/utils/rpc/contract.utils';
import { getBalance } from 'src/utils/token-balance.utils';

export const getLiquidityBakingStake = async (
  farm: LiquidityBakingFarm,
  tezos: TezosToolkit,
  accountPkh: string
): Promise<UserStakeValueInterface | null> => {
  const { contractAddress, fa2TokenId } = farm.stakedToken;
  const sirsTokenContract = await getReadOnlyContract(contractAddress, tezos);
  const depositAmountAtomic = await getBalance(sirsTokenContract, accountPkh, fa2TokenId);

  return depositAmountAtomic.isZero()
    ? null
    : {
        lastStakeId: '0',
        depositAmountAtomic: depositAmountAtomic.toFixed(),
        claimableRewards: '0',
        fullReward: '0',
        rewardsDueDate: Date.now() + Number(farm.vestingPeriodSeconds) * 1000
      };
};
