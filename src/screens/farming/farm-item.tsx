import { ParamsWithKind } from '@taquito/taquito';
import type { default as BigNumber } from 'bignumber.js';
import React, { FC, useCallback } from 'react';
import { useDispatch } from 'react-redux';

import { getHarvestAssetsTransferParams } from 'src/apis/quipuswap-staking';
import { EarnOpportunityItem } from 'src/components/earn-opportunity-item';
import { useReadOnlyTezosToolkit } from 'src/hooks/use-read-only-tezos-toolkit.hook';
import { ConfirmationTypeEnum } from 'src/interfaces/confirm-payload/confirmation-type.enum';
import { UserStakeValueInterface } from 'src/interfaces/user-stake-value.interface';
import { ModalsEnum } from 'src/navigator/enums/modals.enum';
import { ScreensEnum } from 'src/navigator/enums/screens.enum';
import { useNavigateToModal } from 'src/navigator/hooks/use-navigation.hook';
import { useFarmStakeWasLoadingSelector } from 'src/store/farms/selectors';
import { navigateAction } from 'src/store/root-state.actions';
import { Farm } from 'src/types/farm';
import { AnalyticsEventCategory } from 'src/utils/analytics/analytics-event.enum';
import { useAnalytics } from 'src/utils/analytics/use-analytics.hook';
import { doAfterConfirmation } from 'src/utils/farm.utils';
import { isDefined } from 'src/utils/is-defined';

import { HARVEST_CONFIRMATION_TEXT } from './constants';

interface Props {
  farm: Farm;
  lastStakeRecord?: UserStakeValueInterface;
  depositInUsd?: BigNumber;
}

export const FarmItem: FC<Props> = ({ farm, lastStakeRecord, depositInUsd }) => {
  const { id, contractAddress } = farm;
  const dispatch = useDispatch();
  const navigateToModal = useNavigateToModal();
  const tezos = useReadOnlyTezosToolkit();
  const { trackEvent, trackErrorEvent } = useAnalytics();

  const stakeWasLoading = useFarmStakeWasLoadingSelector(contractAddress);

  const navigateToFarm = useCallback(
    () => navigateToModal(ModalsEnum.ManageFarmingPool, { id, contractAddress }),
    [id, contractAddress, navigateToModal]
  );
  const navigateHarvestFarm = useCallback(
    (opParams: Array<ParamsWithKind>) =>
      dispatch(
        navigateAction({
          screen: ModalsEnum.Confirmation,
          params: {
            type: ConfirmationTypeEnum.InternalOperations,
            opParams,
            testID: 'CLAIM_REWARDS'
          }
        })
      ),
    [dispatch]
  );

  const lastStakeId = lastStakeRecord?.lastStakeId;
  const harvestAssetsApi = useCallback(async () => {
    if (!isDefined(lastStakeId)) {
      return;
    }

    try {
      const opParams = await getHarvestAssetsTransferParams(tezos, contractAddress, lastStakeId);

      if ((lastStakeRecord?.rewardsDueDate ?? 0) > Date.now()) {
        const modalAnswerAnalyticsProperties = {
          page: ScreensEnum.Farming,
          farmId: id,
          farmContractAddress: contractAddress
        };

        doAfterConfirmation(
          HARVEST_CONFIRMATION_TEXT,
          'Claim rewards',
          () => {
            trackEvent(
              'CLAIM_REWARDS_MODAL_CONFIRM',
              AnalyticsEventCategory.ButtonPress,
              modalAnswerAnalyticsProperties
            );
            navigateHarvestFarm(opParams);
          },
          () =>
            trackEvent('CLAIM_REWARDS_MODAL_CANCEL', AnalyticsEventCategory.ButtonPress, modalAnswerAnalyticsProperties)
        );
      } else {
        navigateHarvestFarm(opParams);
      }
    } catch (e) {
      trackErrorEvent('FarmHarvestAssetsError', e, [], {
        harvestAssetsInput: { contractAddress, lastStakeId }
      });
    }
  }, [
    lastStakeId,
    lastStakeRecord?.rewardsDueDate,
    id,
    contractAddress,
    tezos,
    trackEvent,
    trackErrorEvent,
    navigateHarvestFarm
  ]);

  return (
    <EarnOpportunityItem
      item={farm}
      depositInUsd={depositInUsd}
      lastStakeRecord={lastStakeRecord}
      navigateToOpportunity={navigateToFarm}
      harvestRewards={harvestAssetsApi}
      stakeWasLoading={stakeWasLoading}
    />
  );
};
