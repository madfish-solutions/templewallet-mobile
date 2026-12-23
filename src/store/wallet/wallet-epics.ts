import { OperationContentsAndResult, OperationContentsAndResultMetadata, OperationResult, OpKind } from '@taquito/rpc';
import { ParamsWithKind } from '@taquito/taquito';
import { BigNumber } from 'bignumber.js';
import { combineEpics } from 'redux-observable';
import { concat, EMPTY, from, of } from 'rxjs';
import { catchError, delay, map, switchMap, concatMap } from 'rxjs/operators';
import { ofType, toPayload } from 'ts-action-operators';

import { BLOCK_DURATION } from 'src/config/fixed-times';
import { LIMIT_FIN_FEATURES } from 'src/config/system';
import { OnRampOverlayState } from 'src/enums/on-ramp-overlay-state.enum';
import { Account } from 'src/interfaces/account.interfaces';
import { ConfirmationTypeEnum } from 'src/interfaces/confirm-payload/confirmation-type.enum';
import { ModalsEnum } from 'src/navigator/enums/modals.enum';
import { Shelter } from 'src/shelter/shelter';
import { showErrorToast, showSuccessToast } from 'src/toast/toast.utils';
import {
  getAccountAddressForEvm,
  getAccountAddressForTezos,
  isFirstHdAccount,
  toDeletableAccount
} from 'src/utils/account.utils';
import { sendErrorAnalyticsEvent } from 'src/utils/analytics/analytics.util';
import { MS_IN_SECOND } from 'src/utils/date.utils';
import { withUserAnalyticsCredentials } from 'src/utils/error-analytics-data.utils';
import { getSelectedAccountFromWallet } from 'src/utils/get-selected-account-from-wallet.util.ts';
import { buildQualifyingSuccessAction } from 'src/utils/in-app-review/qualifying-success';
import { isDefined } from 'src/utils/is-defined';
import { BURN_ADDRESS } from 'src/utils/known-addresses';
import { createReadOnlyTezosToolkit } from 'src/utils/rpc/tezos-toolkit.utils';
import { loadAssetBalance$, fetchAllAssetsBalancesFromTzkt, loadTezosBalances$ } from 'src/utils/token-balance.utils';
import { getTransferParams$ } from 'src/utils/transfer-params.utils';
import { withAllAccounts, withOnRampOverlayState, withAccount } from 'src/utils/wallet.utils';

import { loadLiquidityBakingStakeActions } from '../farms/actions';
import { navigateAction } from '../root-state.actions';
import { hideLoaderAction, setOnRampOverlayStateAction, showLoaderAction } from '../settings/settings-actions';
import type { AnyActionEpic } from '../types';

import {
  deleteAccountActions,
  highPriorityLoadTokenBalanceAction,
  loadTezosBalanceActions,
  loadAssetsBalancesActions,
  sendAssetActions,
  setAccountVisibility,
  setSelectedAccountIdAction,
  waitForOperationCompletionAction
} from './wallet-actions';

type OperationContentsAndResultWithStatus = OperationContentsAndResult & {
  metadata: OperationContentsAndResultMetadata & { operation_result: OperationResult };
};

const hasAccountId = (accounts: Account[], accountId: string) => accounts.some(account => account.id === accountId);

const highPriorityLoadTokenBalanceEpic: AnyActionEpic = (action$, state$) =>
  action$.pipe(
    ofType(highPriorityLoadTokenBalanceAction),
    toPayload(),
    withUserAnalyticsCredentials(state$),
    switchMap(([payload, userAnalyticsCredentials]) =>
      loadAssetBalance$(payload.publicKeyHash, payload.slug, userAnalyticsCredentials).pipe(
        concatMap(balance => {
          // The account can be removed while this request is in flight, for example by a wallet reset.
          if (!hasAccountId(state$.value.wallet.accounts, payload.accountId)) {
            return EMPTY;
          }

          return of(
            isDefined(balance)
              ? loadAssetsBalancesActions.success({
                  accountId: payload.accountId,
                  publicKeyHash: payload.publicKeyHash,
                  balances: { [payload.slug]: balance }
                })
              : loadAssetsBalancesActions.fail(`${payload.slug} balance load FAILED`)
          );
        })
      )
    )
  );

const loadTokensBalancesEpic: AnyActionEpic = (action$, state$) =>
  action$.pipe(
    ofType(loadAssetsBalancesActions.submit),
    withAccount(state$),
    withUserAnalyticsCredentials(state$),
    switchMap(([[_, selectedAccount], { isAnalyticsEnabled, userId, ABTestingCategory }]) => {
      const selectedTezosAddress = getAccountAddressForTezos(selectedAccount);

      if (!selectedTezosAddress) {
        return EMPTY;
      }

      return from(fetchAllAssetsBalancesFromTzkt(selectedTezosAddress)).pipe(
        concatMap(data => {
          if (!hasAccountId(state$.value.wallet.accounts, selectedAccount.id)) {
            return EMPTY;
          }

          return of(
            loadAssetsBalancesActions.success({
              accountId: selectedAccount.id,
              publicKeyHash: selectedTezosAddress,
              balances: data
            })
          );
        }),
        catchError(err => {
          if (!hasAccountId(state$.value.wallet.accounts, selectedAccount.id)) {
            return EMPTY;
          }

          if (isAnalyticsEnabled) {
            sendErrorAnalyticsEvent('LoadTokensBalancesError', err, [selectedTezosAddress], {
              userId,
              ABTestingCategory
            });
          }

          return of(loadAssetsBalancesActions.fail(`${selectedTezosAddress} balance load SKIPPED`)).pipe(delay(5));
        })
      );
    })
  );

const loadTezosBalanceEpic: AnyActionEpic = (action$, state$) =>
  action$.pipe(
    ofType(loadTezosBalanceActions.submit),
    withAllAccounts(state$),
    withAccount(state$),
    withUserAnalyticsCredentials(state$),
    switchMap(([[[, allAccounts], selectedAccount], { isAnalyticsEnabled, userId, ABTestingCategory }]) =>
      loadTezosBalances$(allAccounts.map(getAccountAddressForTezos).filter(isDefined)).pipe(
        withOnRampOverlayState(state$),
        concatMap(([balances, overlayState]) => {
          const currentAccountIds = new Set(state$.value.wallet.accounts.map(account => account.id));
          const balancesByAccountId = allAccounts.reduce<StringRecord>((acc, account) => {
            if (!currentAccountIds.has(account.id)) {
              return acc;
            }

            const tezosAddress = getAccountAddressForTezos(account);
            const balance = tezosAddress ? balances[tezosAddress] : undefined;

            if (isDefined(balance)) {
              acc[account.id] = balance;
            }

            return acc;
          }, {});

          if (Object.keys(balancesByAccountId).length === 0) {
            return EMPTY;
          }

          const successAction = loadTezosBalanceActions.success(balancesByAccountId);
          const selectedTezosAddress = getAccountAddressForTezos(selectedAccount);
          const balance = selectedTezosAddress ? balances[selectedTezosAddress] : undefined;
          const showOnRampAction =
            !LIMIT_FIN_FEATURES &&
            currentAccountIds.has(selectedAccount.id) &&
            overlayState === OnRampOverlayState.Closed &&
            isDefined(balance) &&
            new BigNumber(balance).isZero()
              ? setOnRampOverlayStateAction(OnRampOverlayState.Start)
              : null;

          return showOnRampAction ? [successAction, showOnRampAction] : [successAction];
        }),
        catchError(err => {
          if (!hasAccountId(state$.value.wallet.accounts, selectedAccount.id)) {
            return EMPTY;
          }

          if (isAnalyticsEnabled) {
            sendErrorAnalyticsEvent(
              'LoadTezosBalanceError',
              err,
              [getAccountAddressForTezos(selectedAccount) ?? selectedAccount.id],
              { userId, ABTestingCategory }
            );
          }

          return of(loadTezosBalanceActions.fail(err.message));
        })
      )
    )
  );

const sendAssetEpic: AnyActionEpic = (action$, state$) =>
  action$.pipe(
    ofType(sendAssetActions.submit),
    toPayload(),
    withAccount(state$),
    switchMap(([{ asset, receiverPublicKeyHash, amount }, selectedAccount]) => {
      if (!getAccountAddressForTezos(selectedAccount)) {
        showErrorToast({ description: 'Select a Tezos account to send this asset' });

        return EMPTY;
      }

      return getTransferParams$(asset, undefined, selectedAccount, receiverPublicKeyHash, new BigNumber(amount)).pipe(
        map((transferParams): ParamsWithKind[] => [{ ...transferParams, kind: OpKind.TRANSACTION }]),
        map(opParams => {
          const isBurn = receiverPublicKeyHash === BURN_ADDRESS;

          return navigateAction({
            screen: ModalsEnum.Confirmation,
            params: {
              type: ConfirmationTypeEnum.InternalOperations,
              opParams,
              modalTitle: isBurn ? 'Confirm Burn' : 'Confirm Send',
              qualifyingOperation: isBurn ? undefined : 'send'
            }
          });
        })
      );
    })
  );

const waitForOperationCompletionEpic: AnyActionEpic = (action$, state$) =>
  action$.pipe(
    ofType(waitForOperationCompletionAction),
    toPayload(),
    withUserAnalyticsCredentials(state$),
    switchMap(([{ opHash, sender, qualifyingOperation }, { isAnalyticsEnabled, userId, ABTestingCategory }]) => {
      const tezos = createReadOnlyTezosToolkit(sender);

      return from(
        Promise.all([tezos.operation.createOperation(opHash), tezos.rpc.getConstants()]).then(
          ([operation, constants]) =>
            Promise.all([
              (async () => {
                const confirmation = await operation.confirmation(1);

                const results = await operation.operationResults();

                const lastOperationWithStatus = results
                  ?.filter(
                    (result): result is OperationContentsAndResultWithStatus =>
                      'metadata' in result && 'operation_result' in result.metadata
                  )
                  .at(-1);

                if (
                  !lastOperationWithStatus ||
                  lastOperationWithStatus.metadata.operation_result.status === 'applied'
                ) {
                  return confirmation;
                }

                throw new Error('Failed to confirm operation');
              })(),
              Promise.resolve(constants)
            ])
        )
      ).pipe(
        catchError(err => {
          if (err.message === 'Confirmation polling timed out') {
            return of(undefined);
          } else {
            if (isAnalyticsEnabled) {
              sendErrorAnalyticsEvent('WaitForOperationCompletionEpicError', err, [sender.address], {
                userId,
                ABTestingCategory
              });
            }

            throw new Error(err.message);
          }
        }),
        switchMap(results => {
          if (results) {
            showSuccessToast({
              title: 'Success!',
              description: 'Transaction confirmed',
              operationHash: opHash
            });
          }

          const rawDelay = results && results[1].minimal_block_delay;
          const recordAction =
            results && qualifyingOperation ? buildQualifyingSuccessAction(qualifyingOperation) : null;

          return concat(
            recordAction ? of(recordAction) : EMPTY,
            of(true).pipe(
              delay(rawDelay ? rawDelay.toNumber() * MS_IN_SECOND : BLOCK_DURATION),
              concatMap(() => [
                loadTezosBalanceActions.submit(),
                loadAssetsBalancesActions.submit(),
                loadLiquidityBakingStakeActions.submit(sender.address)
              ])
            )
          );
        }),
        catchError(err => {
          showErrorToast({ description: err.message });

          return EMPTY;
        })
      );
    })
  );

const deleteAccountEpic: AnyActionEpic = (action$, state$) =>
  action$.pipe(
    ofType(deleteAccountActions.submit),
    toPayload(),
    withUserAnalyticsCredentials(state$),
    concatMap(([accountId, { isAnalyticsEnabled, userId, ABTestingCategory }]) => {
      const { wallet } = state$.value;
      const deletableAccount = toDeletableAccount(wallet.accounts.find(({ id }) => id === accountId));

      if (!deletableAccount) {
        return EMPTY;
      }

      const firstHdAccount = wallet.accounts.find(isFirstHdAccount);
      const isSelected = getSelectedAccountFromWallet(wallet)?.id === deletableAccount.id;
      const switchAccountActions =
        isSelected && firstHdAccount
          ? [
              setAccountVisibility({ accountId: firstHdAccount.id, isVisible: true }),
              setSelectedAccountIdAction(firstHdAccount.id)
            ]
          : [];

      return concat(
        of(showLoaderAction()),
        Shelter.removeAccountCredentials$(deletableAccount).pipe(
          concatMap(() => [
            ...switchAccountActions,
            deleteAccountActions.success(deletableAccount),
            hideLoaderAction()
          ]),
          catchError(err => {
            showErrorToast({ description: 'Failed to delete the account. Please try again.' });

            if (isAnalyticsEnabled) {
              sendErrorAnalyticsEvent(
                'DeleteAccountEpicError',
                err,
                [getAccountAddressForTezos(deletableAccount), getAccountAddressForEvm(deletableAccount)].filter(
                  isDefined
                ),
                { userId, ABTestingCategory }
              );
            }

            return of(deleteAccountActions.fail(), hideLoaderAction());
          })
        )
      );
    })
  );

export const walletEpics = combineEpics(
  highPriorityLoadTokenBalanceEpic,
  loadTokensBalancesEpic,
  loadTezosBalanceEpic,
  sendAssetEpic,
  waitForOperationCompletionEpic,
  deleteAccountEpic
);
