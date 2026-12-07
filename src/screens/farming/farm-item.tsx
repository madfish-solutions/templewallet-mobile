import type { default as BigNumber } from 'bignumber.js';
import React, { FC, useCallback } from 'react';

import { EarnOpportunityItem } from 'src/components/earn-opportunity-item';
import { UserStakeValueInterface } from 'src/interfaces/user-stake-value.interface';
import { ModalsEnum } from 'src/navigator/enums/modals.enum';
import { useNavigateToModal } from 'src/navigator/hooks/use-navigation.hook';
import { useLiquidityBakingStakeSelector } from 'src/store/farms/selectors';
import { Farm } from 'src/types/farm';

interface Props {
  farm: Farm;
  lastStakeRecord?: UserStakeValueInterface;
  depositInUsd?: BigNumber;
}

export const FarmItem: FC<Props> = ({ farm, lastStakeRecord, depositInUsd }) => {
  const { id, contractAddress } = farm;
  const navigateToModal = useNavigateToModal();

  const stakeState = useLiquidityBakingStakeSelector();
  const stakeWasLoading = stakeState?.data !== undefined || stakeState?.error !== undefined;

  const navigateToFarm = useCallback(
    () => navigateToModal(ModalsEnum.ManageFarmingPool, { id, contractAddress }),
    [id, contractAddress, navigateToModal]
  );

  return (
    <EarnOpportunityItem
      item={farm}
      depositInUsd={depositInUsd}
      lastStakeRecord={lastStakeRecord}
      navigateToOpportunity={navigateToFarm}
      stakeWasLoading={stakeWasLoading}
    />
  );
};
