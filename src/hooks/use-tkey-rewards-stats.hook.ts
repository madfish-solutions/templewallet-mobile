import { BigNumber } from 'bignumber.js';
import { useEffect, useMemo } from 'react';
import { useDispatch } from 'react-redux';

import { loadBakeryRewardsStatsActions, loadTkeyRewardsStatsActions } from 'src/store/rewards/rewards-actions';
import {
  useBakeryRewardsStatsSelector,
  useIsBakeryRewardsStatsLoadingSelector,
  useIsTkeyRewardsStatsLoadingSelector,
  useTkeyRewardsStatsSelector
} from 'src/store/rewards/rewards-selectors';
import { TkeyRewardsStats } from 'src/store/rewards/rewards-state';
import { isDefined } from 'src/utils/is-defined.ts';

import { useRewardsAddress } from './use-rewards-address.hook';

export interface TkeyRewardsAmounts {
  total: BigNumber;
  lastAmount?: BigNumber;
}

const useTkeyRewardsAmounts = (storedStats: TkeyRewardsStats | nullish) =>
  useMemo(
    (): TkeyRewardsAmounts | undefined =>
      storedStats
        ? {
            total: new BigNumber(storedStats.total),
            lastAmount: isDefined(storedStats.lastAmount) ? new BigNumber(storedStats.lastAmount) : undefined
          }
        : undefined,
    [storedStats]
  );

export const useTkeyRewardsStats = () => {
  const dispatch = useDispatch();
  const rewardsAddress = useRewardsAddress();
  const stats = useTkeyRewardsAmounts(useTkeyRewardsStatsSelector());
  const isLoading = useIsTkeyRewardsStatsLoadingSelector();

  useEffect(() => {
    if (rewardsAddress) {
      dispatch(loadTkeyRewardsStatsActions.submit(rewardsAddress));
    }
  }, [dispatch, rewardsAddress]);

  return { isLoading, stats };
};

export const useBakeryRewardsStats = (tezosAddress: string) => {
  const dispatch = useDispatch();
  const stats = useTkeyRewardsAmounts(useBakeryRewardsStatsSelector(tezosAddress));
  const isLoading = useIsBakeryRewardsStatsLoadingSelector(tezosAddress);

  useEffect(() => void dispatch(loadBakeryRewardsStatsActions.submit(tezosAddress)), [dispatch, tezosAddress]);

  return { isLoading, stats };
};
