import { useSelector } from '../selector';

export const useTkeyRewardsStatsSelector = () => useSelector(state => state.rewards.tkeyStats.data);

export const useIsTkeyRewardsStatsLoadingSelector = () => useSelector(state => state.rewards.tkeyStats.isLoading);

export const useBakeryRewardsStatsSelector = (tezosAddress: string) =>
  useSelector(state => state.rewards.bakeryStats[tezosAddress]?.data);

export const useIsBakeryRewardsStatsLoadingSelector = (tezosAddress: string) =>
  useSelector(state => state.rewards.bakeryStats[tezosAddress]?.isLoading ?? true);

export const useHasSeenRewardsAnnouncementSelector = () =>
  useSelector(state => state.rewards.hasSeenRewardsAnnouncement);
