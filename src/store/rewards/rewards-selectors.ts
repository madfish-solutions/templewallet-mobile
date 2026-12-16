import { useSelector } from '../selector';
import { LoadableEntityState } from '../types';

import { TkeyRewardsStats } from './rewards-state';

const isLoadingOrNeverLoaded = (entity: LoadableEntityState<TkeyRewardsStats | null> | undefined) =>
  !entity || entity.isLoading || (entity.data === null && entity.error === undefined);

export const useTkeyRewardsStatsSelector = () => useSelector(state => state.rewards.tkeyStats.data);

export const useIsTkeyRewardsStatsLoadingSelector = () =>
  useSelector(state => isLoadingOrNeverLoaded(state.rewards.tkeyStats));

export const useBakeryRewardsStatsSelector = (tezosAddress: string) =>
  useSelector(state => state.rewards.bakeryStats[tezosAddress]?.data);

export const useIsBakeryRewardsStatsLoadingSelector = (tezosAddress: string) =>
  useSelector(state => isLoadingOrNeverLoaded(state.rewards.bakeryStats[tezosAddress]));

export const useHasSeenRewardsAnnouncementSelector = () =>
  useSelector(state => state.rewards.hasSeenRewardsAnnouncement);
