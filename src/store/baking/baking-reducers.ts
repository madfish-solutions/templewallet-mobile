import { createReducer } from '@reduxjs/toolkit';

import { resetPermanentInitialSettingsAction } from 'src/store/settings/settings-actions';
import { deleteAccountActions } from 'src/store/wallet/wallet-actions';
import { getAccountAddressForTezos } from 'src/utils/account.utils';

import { createEntity } from '../create-entity';

import {
  delegationSettledAction,
  loadBakersListActions,
  loadSelectedBakerActions,
  waitForDelegationSettlementAction
} from './baking-actions';
import { bakingInitialState, BakingState } from './baking-state';

export const bakingReducers = createReducer<BakingState>(bakingInitialState, builder => {
  builder.addCase(loadSelectedBakerActions.success, (state, { payload: { baker, delegatorAddress } }) => {
    state.selectedBakerDelegatorAddress = delegatorAddress;

    if (baker) {
      state.selectedBaker = baker;
    } else {
      delete state.selectedBaker;
    }
  });

  builder.addCase(loadBakersListActions.submit, state => ({
    ...state,
    bakersList: createEntity(state.bakersList.data, true)
  }));
  builder.addCase(loadBakersListActions.success, (state, { payload: bakersList }) => ({
    ...state,
    bakersList: createEntity(bakersList, false)
  }));
  builder.addCase(loadBakersListActions.fail, (state, { payload: error }) => ({
    ...state,
    bakersList: createEntity([], false, error)
  }));

  builder.addCase(waitForDelegationSettlementAction, (state, { payload: { sender } }) => {
    state.pendingDelegations[sender.address] = true;
  });
  builder.addCase(delegationSettledAction, (state, { payload: tezosAddress }) => {
    delete state.pendingDelegations[tezosAddress];
  });
  builder.addCase(resetPermanentInitialSettingsAction, state => {
    state.pendingDelegations = {};
  });
  builder.addCase(deleteAccountActions.success, (state, { payload: account }) => {
    const tezosAddress = getAccountAddressForTezos(account);

    if (tezosAddress) {
      delete state.pendingDelegations[tezosAddress];
    }
  });
});
