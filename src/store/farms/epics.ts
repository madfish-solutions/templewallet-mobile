import { combineEpics } from 'redux-observable';
import { catchError, from, groupBy, map, mergeMap, of, switchMap } from 'rxjs';
import { ofType } from 'ts-action-operators';

import { getLiquidityBakingFarm } from 'src/apis/liquidity-baking';
import { showErrorToast } from 'src/toast/error-toast.utils';
import { showFailedStakeLoadWarning } from 'src/toast/toast.utils';
import { sendErrorAnalyticsEvent } from 'src/utils/analytics/analytics.util';
import { withUserAnalyticsCredentials } from 'src/utils/error-analytics-data.utils';
import { getAxiosQueryErrorMessage } from 'src/utils/get-axios-query-error-message';
import { createReadOnlyTezosToolkit } from 'src/utils/rpc/tezos-toolkit.utils';

import type { AnyActionEpic } from '../types';

import { loadLiquidityBakingActions, loadLiquidityBakingStakeActions } from './actions';
import { getLiquidityBakingStake } from './utils';

const loadLiquidityBakingStake: AnyActionEpic = (action$, state$) =>
  action$.pipe(
    ofType(loadLiquidityBakingStakeActions.submit),
    withUserAnalyticsCredentials(state$),
    groupBy(([{ payload }]) => payload.accountPkh),
    mergeMap(accountRequests =>
      accountRequests.pipe(
        switchMap(([{ payload }, { isAnalyticsEnabled, userId, ABTestingCategory }]) => {
          const { farm, accountPkh } = payload;
          const tezos = createReadOnlyTezosToolkit();

          return from(getLiquidityBakingStake(farm, tezos, accountPkh)).pipe(
            map(stake => loadLiquidityBakingStakeActions.success({ stake, accountPkh })),
            catchError(error => {
              if (isAnalyticsEnabled) {
                sendErrorAnalyticsEvent(
                  'LoadSingleFarmLastStakeEpicError',
                  error,
                  [accountPkh],
                  { userId, ABTestingCategory },
                  { farm }
                );
              }

              showFailedStakeLoadWarning();

              return of(loadLiquidityBakingStakeActions.fail({ accountPkh, error: getAxiosQueryErrorMessage(error) }));
            })
          );
        })
      )
    )
  );

const loadLiquidityBaking: AnyActionEpic = (action$, state$) =>
  action$.pipe(
    ofType(loadLiquidityBakingActions.submit),
    withUserAnalyticsCredentials(state$),
    switchMap(([{ payload: accountPkh }, { isAnalyticsEnabled, userId, ABTestingCategory }]) =>
      from(getLiquidityBakingFarm()).pipe(
        switchMap(({ item: farm }) =>
          of(loadLiquidityBakingActions.success(farm), loadLiquidityBakingStakeActions.submit({ farm, accountPkh }))
        ),
        catchError(error => {
          const message = getAxiosQueryErrorMessage(error);
          showErrorToast({ description: message });

          if (isAnalyticsEnabled) {
            sendErrorAnalyticsEvent(
              'LoadLiquidityBakingEpicError',
              error,
              [],
              { userId, ABTestingCategory },
              { provider: 'LiquidityBaking' }
            );
          }

          return of(loadLiquidityBakingActions.fail(message));
        })
      )
    )
  );

export const farmsEpics = combineEpics(loadLiquidityBakingStake, loadLiquidityBaking);
