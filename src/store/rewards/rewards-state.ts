import { createEntity } from '../create-entity.ts';
import { LoadableEntityState } from '../types';

export interface TkeyRewardsStats {
  lastAmount?: string;
  lastTransferTs?: string;
  total: string;
}

export interface RewardsState {
  hasSeenRewardsAnnouncement: boolean;
  tkeyStats: LoadableEntityState<TkeyRewardsStats | null>;
  bakeryStats: StringRecord<LoadableEntityState<TkeyRewardsStats | null>>;
}

export const rewardsInitialState: RewardsState = {
  hasSeenRewardsAnnouncement: true,
  tkeyStats: createEntity(null),
  bakeryStats: {}
};
