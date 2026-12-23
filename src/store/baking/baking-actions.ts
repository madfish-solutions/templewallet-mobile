import { createAction } from '@reduxjs/toolkit';

import { BakerInterface } from 'src/apis/baking-bad';
import { TezosReadOnlySignerPayload } from 'src/types/tezos-read-only-signer-payload';

import { createActions } from '../create-actions';

export const loadSelectedBakerActions = createActions<
  void,
  { baker: BakerInterface | null; delegatorAddress?: string },
  string
>('baking/LOAD_SELECTED_BAKER');

export const loadBakersListActions = createActions<void, BakerInterface[], string>('baking/LOAD_BAKERS_LIST');

export const waitForDelegationSettlementAction = createAction<{
  opHash: string;
  sender: TezosReadOnlySignerPayload;
  delegate?: string;
}>('baking/WAIT_FOR_DELEGATION_SETTLEMENT');

export const delegationSettledAction = createAction<string>('baking/DELEGATION_SETTLED');
