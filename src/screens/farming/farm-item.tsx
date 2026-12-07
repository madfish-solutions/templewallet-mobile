import type { default as BigNumber } from 'bignumber.js';
import React, { FC, useCallback } from 'react';

import { LiquidityBakingFarm } from 'src/apis/liquidity-baking/types';
import { EarnOpportunityItem } from 'src/components/earn-opportunity-item';
import { UserStakeValueInterface } from 'src/interfaces/user-stake-value.interface';
import { ModalsEnum } from 'src/navigator/enums/modals.enum';
import { useNavigateToModal } from 'src/navigator/hooks/use-navigation.hook';

interface Props {
  farm: LiquidityBakingFarm;
  lastStakeRecord?: UserStakeValueInterface;
  depositInUsd?: BigNumber;
}

export const FarmItem: FC<Props> = ({ farm, lastStakeRecord, depositInUsd }) => {
  const { id, contractAddress } = farm;
  const navigateToModal = useNavigateToModal();

  const navigateToFarm = useCallback(
    () => navigateToModal(ModalsEnum.ManageFarmingPool, { id, contractAddress }),
    [id, contractAddress, navigateToModal]
  );

  return (
    <EarnOpportunityItem
      item={farm}
      depositInUsd={depositInUsd}
      hasDeposit={lastStakeRecord?.lastStakeId !== undefined}
      navigateToOpportunity={navigateToFarm}
    />
  );
};
