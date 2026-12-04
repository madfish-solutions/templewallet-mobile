import { createReducer } from '@reduxjs/toolkit';
import { REHYDRATE } from 'redux-persist';

import { getAccountAddressForTezos } from 'src/utils/account.utils';

import { deleteAccountActions } from '../wallet/wallet-actions';

import {
  cacheSaplingCredentialsAction,
  cancelSaplingPreparationAction,
  clearPreparedOpParamsAction,
  clearSaplingCredentialsAction,
  loadSaplingCredentialsActions,
  loadSaplingTransactionHistoryActions,
  loadShieldedBalanceActions,
  prepareSaplingTransactionActions,
  setShieldedBalanceLoadingAction,
  setHasSeenAnnouncementAction
} from './sapling-actions';
import { SaplingState, saplingInitialState, initialSaplingAccountState } from './sapling-state';

export const saplingReducers = createReducer<SaplingState>(saplingInitialState, builder => {
  builder.addCase(loadSaplingCredentialsActions.success, (state, { payload }) => {
    const { publicKeyHash, saplingAddress, viewingKey } = payload;
    state.accountsRecord[publicKeyHash] = {
      ...(state.accountsRecord[publicKeyHash] ?? initialSaplingAccountState),
      saplingAddress,
      viewingKey,
      isCredentialsLoaded: true
    };
  });

  builder.addCase(cacheSaplingCredentialsAction, (state, { payload: credentialsList }) => {
    for (const { publicKeyHash, saplingAddress, viewingKey } of credentialsList) {
      state.accountsRecord[publicKeyHash] = {
        ...(state.accountsRecord[publicKeyHash] ?? initialSaplingAccountState),
        saplingAddress,
        viewingKey,
        isCredentialsLoaded: true,
        failedToLoadCredentials: false
      };
    }
  });

  builder.addCase(loadSaplingCredentialsActions.fail, (state, { payload }) => {
    const { publicKeyHash } = payload;
    state.accountsRecord[publicKeyHash] = {
      ...(state.accountsRecord[publicKeyHash] ?? initialSaplingAccountState),
      failedToLoadCredentials: true
    };
  });

  builder.addCase(setShieldedBalanceLoadingAction, (state, { payload: publicKeyHash }) => {
    if (state.accountsRecord[publicKeyHash]?.isCredentialsLoaded) {
      state.accountsRecord[publicKeyHash].isBalanceLoading = true;
    }
  });

  builder.addCase(loadShieldedBalanceActions.success, (state, { payload }) => {
    const { publicKeyHash, balance } = payload;

    if (!state.accountsRecord[publicKeyHash]) {
      // Shielded balance arrived after resetting the app
      return;
    }

    state.accountsRecord[publicKeyHash].shieldedBalance = balance;
    state.accountsRecord[publicKeyHash].isBalanceLoading = false;
  });

  builder.addCase(loadShieldedBalanceActions.fail, (state, { payload: _error }) => {
    for (const pkh of Object.keys(state.accountsRecord)) {
      state.accountsRecord[pkh].isBalanceLoading = false;
    }
  });

  builder.addCase(setHasSeenAnnouncementAction, state => {
    state.hasSeenAnnouncement = true;
  });

  builder.addCase(prepareSaplingTransactionActions.submit, state => {
    state.isPreparing = true;
    state.preparedOpParams = null;
  });

  builder.addCase(prepareSaplingTransactionActions.success, (state, { payload }) => {
    state.isPreparing = false;
    // @ts-expect-error: Immer's Draft<ParamsWithKind[]> exceeds TS type depth limit
    state.preparedOpParams = payload;
  });

  builder.addCase(prepareSaplingTransactionActions.fail, state => {
    state.isPreparing = false;
    state.preparedOpParams = null;
  });

  builder.addCase(cancelSaplingPreparationAction, state => {
    state.isPreparing = false;
    state.preparedOpParams = null;
  });

  builder.addCase(loadSaplingTransactionHistoryActions.submit, (state, _action) => {
    for (const pkh of Object.keys(state.accountsRecord)) {
      if (state.accountsRecord[pkh].isCredentialsLoaded) {
        state.accountsRecord[pkh].isHistoryLoading = true;
      }
    }
  });

  builder.addCase(loadSaplingTransactionHistoryActions.success, (state, { payload }) => {
    const { publicKeyHash, transactions } = payload;

    if (!state.accountsRecord[publicKeyHash]) {
      // Transaction history arrived after resetting the app
      return;
    }

    state.accountsRecord[publicKeyHash].transactionHistory = transactions;
    state.accountsRecord[publicKeyHash].isHistoryLoading = false;
  });

  builder.addCase(loadSaplingTransactionHistoryActions.fail, (state, { payload: _error }) => {
    for (const pkh of Object.keys(state.accountsRecord)) {
      state.accountsRecord[pkh].isHistoryLoading = false;
    }
  });

  builder.addCase(clearPreparedOpParamsAction, state => {
    state.preparedOpParams = null;
  });

  builder.addCase(clearSaplingCredentialsAction, state => {
    for (const pkh of Object.keys(state.accountsRecord)) {
      state.accountsRecord[pkh].viewingKey = null;
      state.accountsRecord[pkh].isCredentialsLoaded = false;
      state.accountsRecord[pkh].isBalanceLoading = false;
    }
  });

  builder.addCase(deleteAccountActions.success, (state, { payload: account }) => {
    const publicKeyHash = getAccountAddressForTezos(account);

    if (publicKeyHash) {
      delete state.accountsRecord[publicKeyHash];
    }
  });

  // Clear transient preparation state on app restart/rehydration
  builder.addCase(REHYDRATE, state => {
    state.isPreparing = false;
    state.preparedOpParams = null;
  });
});
