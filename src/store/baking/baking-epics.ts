import retry from 'async-retry';
import { combineEpics } from 'redux-observable';
import { defer, EMPTY, from, merge, of, race, timer } from 'rxjs';
import { catchError, filter, map, mergeMap, switchMap, take } from 'rxjs/operators';
import { ofType, toPayload } from 'ts-action-operators';

import { BakerInterface, bakingBadApi, fetchBaker, buildUnknownBaker } from 'src/apis/baking-bad';
import { DELEGATION_SETTLEMENT_TIMEOUT } from 'src/config/fixed-times';
import type { AnyActionEpic } from 'src/store/types';
import { getAccountAddressForTezos, getAccountForTezos } from 'src/utils/account.utils';
import { sendErrorAnalyticsEvent } from 'src/utils/analytics/analytics.util';
import { withUserAnalyticsCredentials } from 'src/utils/error-analytics-data.utils';
import { createReadOnlyTezosToolkit } from 'src/utils/rpc/tezos-toolkit.utils';
import { RPC_RETRY_OPTIONS } from 'src/utils/tezos.util';
import { withAccount } from 'src/utils/wallet.utils';

import {
  delegationSettledAction,
  loadBakersListActions,
  loadSelectedBakerActions,
  waitForDelegationSettlementAction
} from './baking-actions';

const loadSelectedBakerAddressEpic: AnyActionEpic = (action$, state$) =>
  action$.pipe(
    ofType(loadSelectedBakerActions.submit),
    withAccount(state$),
    withUserAnalyticsCredentials(state$),
    switchMap(([[, selectedAccount], { userId, ABTestingCategory, isAnalyticsEnabled }]) => {
      const selectedTezosAddress = getAccountAddressForTezos(selectedAccount);

      if (!selectedTezosAddress) {
        return of(loadSelectedBakerActions.success(null));
      }

      const tezos = createReadOnlyTezosToolkit(getAccountForTezos(selectedAccount));
      let fetchedBakerAddress: string | nullish;

      return from(retry(() => tezos.rpc.getDelegate(selectedTezosAddress), RPC_RETRY_OPTIONS)).pipe(
        switchMap(bakerAddress => {
          fetchedBakerAddress = bakerAddress;

          return bakerAddress
            ? from(fetchBaker(bakerAddress)).pipe(map(baker => baker || buildUnknownBaker(bakerAddress)))
            : of(null);
        }),
        map(baker => loadSelectedBakerActions.success(baker)),
        catchError(error => {
          console.error(error);

          if (isAnalyticsEnabled) {
            sendErrorAnalyticsEvent(
              'LoadSelectedBakerAddressEpicError',
              error,
              [selectedTezosAddress],
              { userId, ABTestingCategory },
              { fetchedBakerAddress }
            );
          }

          return of(loadSelectedBakerActions.fail(error.message));
        })
      );
    })
  );

const loadBakersListEpic: AnyActionEpic = (action$, state$) =>
  action$.pipe(
    ofType(loadBakersListActions.submit),
    withUserAnalyticsCredentials(state$),
    switchMap(([, { userId, ABTestingCategory, isAnalyticsEnabled }]) =>
      from(
        bakingBadApi.get<BakerInterface[]>('/bakers', {
          params: {
            status: 'active'
          }
        })
      ).pipe(
        map(({ data }) => loadBakersListActions.success(data)),
        catchError(error => {
          console.error(error);

          if (isAnalyticsEnabled) {
            sendErrorAnalyticsEvent('LoadBakersListEpicError', error, [], { userId, ABTestingCategory });
          }

          return of(loadBakersListActions.fail(error.message));
        })
      )
    )
  );

const waitForDelegationSettlementEpic: AnyActionEpic = (action$, state$) =>
  action$.pipe(
    ofType(waitForDelegationSettlementAction),
    toPayload(),
    mergeMap(({ opHash, sender, delegate }) => {
      const delegateApplied$ = action$.pipe(
        ofType(loadSelectedBakerActions.success),
        withAccount(state$),
        filter(
          ([{ payload: selectedBaker }, selectedAccount]) =>
            getAccountAddressForTezos(selectedAccount) === sender.address && selectedBaker?.address === delegate
        )
      );
      const reloadSelectedBakerOnInclusion$ = defer(() =>
        createReadOnlyTezosToolkit(sender)
          .operation.createOperation(opHash)
          .then(operation => operation.confirmation(1))
      ).pipe(
        map(() => loadSelectedBakerActions.submit()),
        catchError(() => EMPTY)
      );

      return merge(
        race(delegateApplied$, timer(DELEGATION_SETTLEMENT_TIMEOUT)).pipe(
          take(1),
          map(() => delegationSettledAction(sender.address))
        ),
        reloadSelectedBakerOnInclusion$
      );
    })
  );

export const bakingEpics = combineEpics(
  loadSelectedBakerAddressEpic,
  loadBakersListEpic,
  waitForDelegationSettlementEpic
);
