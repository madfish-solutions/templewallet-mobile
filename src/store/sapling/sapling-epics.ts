import { Action } from '@reduxjs/toolkit';
import { RpcClient } from '@taquito/rpc';
import { combineEpics, StateObservable } from 'redux-observable';
import { concat, EMPTY, from, Observable, of } from 'rxjs';
import { catchError, concatMap, endWith, filter, map, startWith, switchMap, takeUntil } from 'rxjs/operators';
import { ofType, toPayload } from 'ts-action-operators';

import { AccountTypeEnum } from 'src/enums/account-type.enum';
import { TempleChainKind } from 'src/enums/temple-chain-kind.enum';
import { ConfirmationTypeEnum } from 'src/interfaces/confirm-payload/confirmation-type.enum';
import { ConfirmationModalParams } from 'src/modals/confirmation-modal/confirmation-modal.params';
import { ModalsEnum } from 'src/navigator/enums/modals.enum';
import { Shelter } from 'src/shelter/shelter';
import { hasSameChainAddress } from 'src/shelter/utils/common.utils';
import { showErrorToast } from 'src/toast/toast.utils';
import { getAccountAddressForTezos } from 'src/utils/account.utils';
import { getSelectedAccountFromWallet } from 'src/utils/get-selected-account-from-wallet.util.ts';
import { getFallbackRpcClient } from 'src/utils/rpc/fallback-rpc';
import { withAccount } from 'src/utils/wallet.utils';

import { navigateAction, navigateBackAction } from '../root-state.actions';
import { hideLoaderAction, showLoaderAction } from '../settings/settings-actions';
import type { AnyActionEpic, RootState } from '../types';
import { addAccountAction, loadTezosBalanceActions, setSelectedAccountIdAction } from '../wallet/wallet-actions';

import {
  cancelSaplingPreparationAction,
  clearSaplingCredentialsAction,
  loadSaplingCredentialsActions,
  loadSaplingTransactionHistoryActions,
  loadShieldedBalanceActions,
  prepareSaplingTransactionActions,
  PrepareSaplingTxPayload,
  setShieldedBalanceLoadingAction
} from './sapling-actions';
import { saplingService, clearSaplingServiceCache } from './sapling-service';

const withSaplingSpendingKey$ = (
  publicKeyHash: string,
  hdIndex: number | undefined,
  next: (sask: string) => Observable<Action>,
  error: (err: unknown) => Observable<Action>,
  cancel$?: Observable<unknown>
) =>
  Shelter.revealSaplingSpendingKey$(publicKeyHash).pipe(
    switchMap(sask => {
      if (sask) {
        return next(sask);
      }

      const restoreSaplingSpendingKey$ =
        hdIndex === undefined
          ? Shelter.restoreImportedAccountSaplingSpendingKey$(publicKeyHash)
          : Shelter.restoreHdAccountSaplingSpendingKey$(hdIndex);
      const cancelableRestore$ = cancel$
        ? restoreSaplingSpendingKey$.pipe(takeUntil(cancel$))
        : restoreSaplingSpendingKey$;

      return cancelableRestore$.pipe(
        switchMap(next),
        startWith(showLoaderAction()),
        endWith(hideLoaderAction()),
        catchError(err => concat(of(hideLoaderAction()), error(err)))
      );
    })
  );

const loadSaplingCredentialsEpic: AnyActionEpic = (action$, state$) =>
  action$.pipe(
    ofType(loadSaplingCredentialsActions.submit),
    withAccount(state$),
    switchMap(([, selectedAccount]) => {
      const publicKeyHash = getAccountAddressForTezos(selectedAccount);

      if (!publicKeyHash) {
        return EMPTY;
      }

      const { type } = selectedAccount;

      if (type === AccountTypeEnum.WATCH_ONLY_DEBUG) {
        return of(
          loadSaplingCredentialsActions.fail({
            publicKeyHash,
            error: 'Cannot get sapling credentials for watch-only accounts'
          })
        );
      }

      const hdIndex = type === AccountTypeEnum.HD ? selectedAccount.hdIndex : undefined;

      return withSaplingSpendingKey$(
        publicKeyHash,
        hdIndex,
        sask =>
          from(saplingService.deriveCredentials(sask)).pipe(
            // The account can be deleted while its credentials are being derived.
            filter(() => hasSameChainAddress(state$.value.wallet.accounts, TempleChainKind.Tezos, publicKeyHash)),
            map(({ saplingAddress, viewingKey }) =>
              loadSaplingCredentialsActions.success({ publicKeyHash, saplingAddress, viewingKey })
            )
          ),
        err => {
          showErrorToast({
            description: err instanceof Error ? err.message : 'Failed to load sapling credentials'
          });

          return of(
            loadSaplingCredentialsActions.fail({
              publicKeyHash,
              error: err instanceof Error ? err.message : 'Unknown error'
            })
          );
        }
      );
    })
  );

const loadShieldedBalanceEpic: AnyActionEpic = (action$, state$) =>
  action$.pipe(
    ofType(loadShieldedBalanceActions.submit),
    withAccount(state$),
    switchMap(([, selectedAccount]) => {
      const publicKeyHash = getAccountAddressForTezos(selectedAccount);

      if (!publicKeyHash) {
        return EMPTY;
      }

      const saplingState = state$.value.sapling.accountsRecord[publicKeyHash];

      if (saplingState?.viewingKey == null) {
        return EMPTY;
      }

      return from(saplingService.getShieldedBalance(saplingState.viewingKey, getFallbackRpcClient())).pipe(
        concatMap(balance =>
          of(
            loadShieldedBalanceActions.success({
              publicKeyHash,
              balance
            })
          )
        ),
        startWith(setShieldedBalanceLoadingAction(publicKeyHash)),
        catchError(err => {
          showErrorToast({ description: err instanceof Error ? err.message : 'Failed to load shielded balance' });

          return of(loadShieldedBalanceActions.fail(err instanceof Error ? err.message : 'Unknown error'));
        })
      );
    })
  );

const prepareSaplingTransactionEpic: AnyActionEpic = (action$, state$) =>
  action$.pipe(
    ofType(prepareSaplingTransactionActions.submit),
    toPayload(),
    withAccount(state$),
    switchMap(([payload, selectedAccount]) => {
      const publicKeyHash = getAccountAddressForTezos(selectedAccount);

      if (!publicKeyHash) {
        return EMPTY;
      }

      const cancelPreparation$ = action$.pipe(ofType(cancelSaplingPreparationAction));
      const confirmationParams: ConfirmationModalParams =
        payload.isRebalance === true
          ? {
              type: ConfirmationTypeEnum.RebalanceOperation,
              direction: payload.type === 'shield' ? 'shield' : 'unshield',
              amount: payload.amount
            }
          : {
              type: ConfirmationTypeEnum.InternalOperations,
              opParams: [],
              saplingAmount: payload.amount,
              saplingType: payload.type,
              qualifyingOperation: 'send'
            };

      const hdIndex = selectedAccount.type === AccountTypeEnum.HD ? selectedAccount.hdIndex : undefined;

      return concat(
        of(navigateAction({ screen: ModalsEnum.Confirmation, params: confirmationParams })),
        withSaplingSpendingKey$(
          publicKeyHash,
          hdIndex,
          sask =>
            from(prepareSaplingTx(sask, payload, publicKeyHash, getFallbackRpcClient(), state$)).pipe(
              takeUntil(cancelPreparation$),
              map(opParams => prepareSaplingTransactionActions.success(opParams))
            ),
          err => {
            showErrorToast({ description: err instanceof Error ? err.message : 'Failed to prepare transaction' });

            return from([
              prepareSaplingTransactionActions.fail(err instanceof Error ? err.message : 'Unknown error'),
              navigateBackAction()
            ]);
          },
          cancelPreparation$
        )
      );
    })
  );

async function prepareSaplingTx(
  sask: string,
  payload: PrepareSaplingTxPayload,
  publicKeyHash: string,
  rpcClient: RpcClient,
  state$: StateObservable<RootState>
) {
  const { BigNumber } = await import('bignumber.js');
  const amount = new BigNumber(payload.amount);

  switch (payload.type) {
    case 'shield': {
      const saplingAddress =
        payload.recipientAddress || state$.value.sapling.accountsRecord[publicKeyHash]?.saplingAddress;

      if (saplingAddress == null) {
        throw new Error('Sapling address not available');
      }

      const result = await saplingService.prepareShieldTransaction({
        spendingKey: sask,
        saplingAddress,
        amount,
        rpcClient,
        memo: payload.memo
      });

      return result.opParams;
    }
    case 'unshield': {
      const result = await saplingService.prepareUnshieldTransaction({
        spendingKey: sask,
        recipientPublicKeyHash: payload.recipientAddress,
        amount,
        rpcClient
      });

      return result.opParams;
    }
    case 'transfer': {
      const result = await saplingService.prepareSaplingTransfer({
        spendingKey: sask,
        recipientSaplingAddress: payload.recipientAddress,
        amount,
        memo: payload.memo,
        rpcClient
      });

      return result.opParams;
    }
    default:
      throw new Error(`Unknown sapling transaction type: ${payload.type}`);
  }
}

const loadSaplingTransactionHistoryEpic: AnyActionEpic = (action$, state$) =>
  action$.pipe(
    ofType(loadSaplingTransactionHistoryActions.submit),
    withAccount(state$),
    switchMap(([, selectedAccount]) => {
      const publicKeyHash = getAccountAddressForTezos(selectedAccount);

      if (!publicKeyHash) {
        return EMPTY;
      }

      const saplingState = state$.value.sapling.accountsRecord[publicKeyHash];

      if (saplingState?.viewingKey == null) {
        return EMPTY;
      }

      return from(saplingService.getTransactionHistory(saplingState.viewingKey, getFallbackRpcClient())).pipe(
        concatMap(history => {
          const allTransactions = [...history.incoming, ...history.outgoing].sort((a, b) => b.position - a.position);

          return of(
            loadSaplingTransactionHistoryActions.success({
              publicKeyHash,
              transactions: allTransactions
            })
          );
        }),
        catchError(err => {
          showErrorToast({
            description: err instanceof Error ? err.message : 'Failed to load transaction history'
          });

          return of(loadSaplingTransactionHistoryActions.fail(err instanceof Error ? err.message : 'Unknown error'));
        })
      );
    })
  );

const clearCacheOnAccountSwitchEpic: AnyActionEpic = action$ =>
  action$.pipe(
    ofType(setSelectedAccountIdAction, clearSaplingCredentialsAction),
    map(() => {
      clearSaplingServiceCache();

      return { type: 'sapling/CACHE_CLEARED' };
    })
  );

const clearCacheOnLockEpic: AnyActionEpic = () =>
  Shelter.isLocked$.pipe(
    filter(isLocked => isLocked),
    map(() => {
      clearSaplingServiceCache();

      return { type: 'sapling/CACHE_CLEARED' };
    })
  );

const refreshBalanceAfterTxEpic: AnyActionEpic = (action$, state$) =>
  action$.pipe(
    ofType(loadTezosBalanceActions.success),
    withAccount(state$),
    filter(([, selectedAccount]) => {
      const { sapling } = state$.value;
      const publicKeyHash = getAccountAddressForTezos(selectedAccount);
      const saplingState = publicKeyHash ? sapling.accountsRecord[publicKeyHash] : undefined;

      return Boolean(saplingState?.isCredentialsLoaded);
    }),
    map(() => loadShieldedBalanceActions.submit())
  );

const shouldAutoLoadCredentials = (state$: StateObservable<RootState>) => {
  const { wallet, sapling } = state$.value;
  const selectedAccount = getSelectedAccountFromWallet(wallet);
  const selectedTezosAddress = selectedAccount ? getAccountAddressForTezos(selectedAccount) : undefined;
  const saplingState = selectedTezosAddress ? sapling.accountsRecord[selectedTezosAddress] : undefined;

  return (
    Boolean(selectedTezosAddress) &&
    !saplingState?.isCredentialsLoaded &&
    !saplingState?.failedToLoadCredentials &&
    selectedAccount?.type !== AccountTypeEnum.WATCH_ONLY_DEBUG
  );
};

let prevLocked: boolean | undefined;
/** Auto-load sapling credentials when the app is unlocked */
const autoLoadCredentialsOnUnlockEpic: AnyActionEpic = (_action$, state$) =>
  Shelter.isLocked$.pipe(
    filter(isLocked => {
      if (isLocked === prevLocked) {
        return false;
      }

      prevLocked = isLocked;

      return !isLocked;
    }),
    filter(() => shouldAutoLoadCredentials(state$)),
    map(() => loadSaplingCredentialsActions.submit())
  );

/** Auto-load credentials when account is added or selected account changes */
const autoLoadCredentialsOnAccountSwitchEpic: AnyActionEpic = (action$, state$) =>
  action$.pipe(
    ofType(addAccountAction, setSelectedAccountIdAction),
    filter(() => shouldAutoLoadCredentials(state$)),
    map(() => loadSaplingCredentialsActions.submit())
  );

/** Auto-load shielded balance once credentials are successfully loaded */
const autoLoadBalanceAfterCredentialsEpic: AnyActionEpic = action$ =>
  action$.pipe(
    ofType(loadSaplingCredentialsActions.success),
    map(() => loadShieldedBalanceActions.submit())
  );

export const saplingEpics = combineEpics(
  loadSaplingCredentialsEpic,
  loadShieldedBalanceEpic,
  loadSaplingTransactionHistoryEpic,
  prepareSaplingTransactionEpic,
  clearCacheOnAccountSwitchEpic,
  clearCacheOnLockEpic,
  refreshBalanceAfterTxEpic,
  autoLoadCredentialsOnUnlockEpic,
  autoLoadCredentialsOnAccountSwitchEpic,
  autoLoadBalanceAfterCredentialsEpic
);
