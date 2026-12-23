import { createReducer } from '@reduxjs/toolkit';

import { getAccountAddressForTezos } from 'src/utils/account.utils';

import { createEntity } from '../create-entity';
import { deleteAccountActions } from '../wallet/wallet-actions';

import {
  loadBakeryRewardsStatsActions,
  loadTkeyRewardsStatsActions,
  setHasSeenRewardsAnnouncementAction
} from './rewards-actions';
import { rewardsInitialState, RewardsState } from './rewards-state';

export const rewardsReducer = createReducer<RewardsState>(rewardsInitialState, builder => {
  builder.addCase(loadTkeyRewardsStatsActions.submit, state => {
    state.tkeyStats = createEntity(state.tkeyStats.data, true);
  });
  builder.addCase(loadTkeyRewardsStatsActions.success, (state, { payload: stats }) => {
    state.tkeyStats = createEntity(stats, false);
  });
  builder.addCase(loadTkeyRewardsStatsActions.fail, (state, { payload: error }) => {
    state.tkeyStats = createEntity(state.tkeyStats.data, false, error);
  });
  builder.addCase(loadBakeryRewardsStatsActions.submit, (state, { payload: tezosAddress }) => {
    state.bakeryStats[tezosAddress] = createEntity(state.bakeryStats[tezosAddress]?.data ?? null, true);
  });
  builder.addCase(loadBakeryRewardsStatsActions.success, (state, { payload: { tezosAddress, stats } }) => {
    state.bakeryStats[tezosAddress] = createEntity(stats, false);
  });
  builder.addCase(loadBakeryRewardsStatsActions.fail, (state, { payload: { tezosAddress, error } }) => {
    state.bakeryStats[tezosAddress] = createEntity(state.bakeryStats[tezosAddress]?.data ?? null, false, error);
  });
  builder.addCase(deleteAccountActions.success, (state, { payload: account }) => {
    const tezosAddress = getAccountAddressForTezos(account);

    if (tezosAddress) {
      delete state.bakeryStats[tezosAddress];
    }
  });
  builder.addCase(setHasSeenRewardsAnnouncementAction, state => {
    state.hasSeenRewardsAnnouncement = true;
  });
});
