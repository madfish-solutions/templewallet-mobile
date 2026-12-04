import { createReducer } from '@reduxjs/toolkit';

import { createEntity } from '../create-entity';
import { deleteAccountActions } from '../wallet/wallet-actions';

import { isAccountConnection } from './connection.utils';
import { loadTokensApyActions, loadDAppsListActions, loadConnectionsActions } from './d-apps-actions';
import { dAppsInitialState, DAppsState } from './d-apps-state';

export const dAppsReducers = createReducer<DAppsState>(dAppsInitialState, builder => {
  builder.addCase(loadConnectionsActions.submit, state => ({
    ...state,
    connections: createEntity(state.connections.data, true)
  }));
  builder.addCase(loadConnectionsActions.success, (state, { payload: connections }) => ({
    ...state,
    connections: createEntity(connections, false)
  }));
  builder.addCase(loadConnectionsActions.fail, (state, { payload: error }) => ({
    ...state,
    connections: createEntity(state.connections.data, false, error)
  }));

  builder.addCase(deleteAccountActions.success, (state, { payload: account }) => {
    state.connections.data = state.connections.data.filter(connection => !isAccountConnection(connection, account));
  });

  builder.addCase(loadDAppsListActions.submit, state => ({
    ...state,
    dappsList: createEntity(state.dappsList.data, true)
  }));
  builder.addCase(loadDAppsListActions.success, (state, { payload: dappsList }) => ({
    ...state,
    dappsList: createEntity(dappsList, false)
  }));
  builder.addCase(loadDAppsListActions.fail, (state, { payload: error }) => ({
    ...state,
    dappsList: createEntity([], false, error)
  }));
  builder.addCase(loadTokensApyActions.success, (state, { payload: tokensApyRates }) => ({ ...state, tokensApyRates }));
});
