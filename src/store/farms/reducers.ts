import { createReducer } from '@reduxjs/toolkit';

import { createEntity } from '../create-entity';

import { loadLiquidityBakingActions, loadLiquidityBakingStakeActions } from './actions';
import { farmsInitialState, FarmsState } from './state';

export const farmsReducer = createReducer<FarmsState>(farmsInitialState, builder => {
  builder.addCase(loadLiquidityBakingActions.submit, state => {
    state.liquidityBaking = createEntity(state.liquidityBaking.data, true);
  });
  builder.addCase(loadLiquidityBakingActions.success, (state, { payload }) => {
    state.liquidityBaking = createEntity(payload);
  });
  builder.addCase(loadLiquidityBakingActions.fail, (state, { payload }) => {
    state.liquidityBaking = createEntity(state.liquidityBaking.data, false, payload);
  });

  builder.addCase(loadLiquidityBakingStakeActions.submit, (state, { payload: { accountPkh } }) => {
    state.stakes[accountPkh] = createEntity(state.stakes[accountPkh]?.data, true);
  });
  builder.addCase(loadLiquidityBakingStakeActions.success, (state, { payload: { accountPkh, stake } }) => {
    state.stakes[accountPkh] = createEntity(stake);
  });
  builder.addCase(loadLiquidityBakingStakeActions.fail, (state, { payload: { accountPkh, error } }) => {
    state.stakes[accountPkh] = createEntity(state.stakes[accountPkh]?.data, false, error);
  });
});
