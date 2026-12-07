import { combineEpics } from 'redux-observable';
import { catchError, from, groupBy, map, mergeMap, of, switchMap } from 'rxjs';
import { ofType } from 'ts-action-operators';

import { getLiquidityBakingFarm } from 'src/apis/liquidity-baking';
import { getV3FarmsList } from 'src/apis/quipuswap-staking';
import { FarmsProviderEnum } from 'src/enums/farms-provider.enum';
import { showErrorToast } from 'src/toast/error-toast.utils';
import { showFailedStakeLoadWarning } from 'src/toast/toast.utils';
import { sendErrorAnalyticsEvent } from 'src/utils/analytics/analytics.util';
import {
  AnalyticsError,
  UserAnalyticsCredentials,
  withUserAnalyticsCredentials
} from 'src/utils/error-analytics-data.utils';
import { getAxiosQueryErrorMessage } from 'src/utils/get-axios-query-error-message';
import { createReadOnlyTezosToolkit } from 'src/utils/rpc/tezos-toolkit.utils';

import type { AnyActionEpic } from '../types';

import { loadFarmsAndStakesAction, loadFarmsByProviderActions, loadSingleFarmStakeActions } from './actions';
import { getFarmStake, toUserStakeValueInterface } from './utils';

const makeFarmsListErrorHandlerBase =
  (event: string) =>
  (err: unknown, userAnalyticsCredentials: UserAnalyticsCredentials, farmsProvider?: FarmsProviderEnum) => {
    const { userId, ABTestingCategory, isAnalyticsEnabled } = userAnalyticsCredentials;
    const internalError = err instanceof AnalyticsError ? err.error : err;
    const additionalProperties = err instanceof AnalyticsError ? err.additionalProperties : {};
    showErrorToast({ description: getAxiosQueryErrorMessage(internalError) });

    if (isAnalyticsEnabled) {
      sendErrorAnalyticsEvent(
        event,
        internalError,
        [],
        { userId, ABTestingCategory },
        { provider: farmsProvider, ...additionalProperties }
      );
    }
  };

const loadSingleFarmLastStake: AnyActionEpic = (action$, state$) =>
  action$.pipe(
    ofType(loadSingleFarmStakeActions.submit),
    withUserAnalyticsCredentials(state$),
    mergeMap(([{ payload }, { isAnalyticsEnabled, userId, ABTestingCategory }]) => {
      const { farm, accountPkh } = payload;
      const tezos = createReadOnlyTezosToolkit();

      return from(getFarmStake(farm, tezos, accountPkh)).pipe(
        map(stake =>
          loadSingleFarmStakeActions.success({
            stake: stake && toUserStakeValueInterface(stake, farm.vestingPeriodSeconds),
            farmAddress: farm.contractAddress,
            accountPkh
          })
        ),
        catchError(err => {
          if (isAnalyticsEnabled) {
            sendErrorAnalyticsEvent(
              'LoadSingleFarmLastStakeEpicError',
              err,
              [accountPkh],
              { userId, ABTestingCategory },
              { farm }
            );
          }

          showFailedStakeLoadWarning();

          return of(
            loadSingleFarmStakeActions.fail({
              farmAddress: farm.contractAddress,
              accountPkh,
              error: getAxiosQueryErrorMessage(err)
            })
          );
        })
      );
    })
  );

const getFarmsByProvider = (provider: FarmsProviderEnum) =>
  provider === FarmsProviderEnum.LiquidityBaking ? getLiquidityBakingFarm().then(farm => [farm]) : getV3FarmsList();

const loadFarmsByProviderErrorHandlerBase = makeFarmsListErrorHandlerBase('LoadFarmsByProviderEpicError');
const loadFarmsByProvider: AnyActionEpic = (action$, state$) =>
  action$.pipe(
    ofType(loadFarmsByProviderActions.submit),
    withUserAnalyticsCredentials(state$),
    mergeMap(([{ payload: farmsProvider }, userAnalyticsCredentials]) => {
      return from(getFarmsByProvider(farmsProvider)).pipe(
        map(data => loadFarmsByProviderActions.success({ data, provider: farmsProvider })),
        catchError(err => {
          loadFarmsByProviderErrorHandlerBase(err, userAnalyticsCredentials, farmsProvider);

          return of(
            loadFarmsByProviderActions.fail({ provider: farmsProvider, error: getAxiosQueryErrorMessage(err) })
          );
        })
      );
    })
  );

const loadFarmsAndStakesErrorHandler = makeFarmsListErrorHandlerBase('LoadFarmsAndStakesEpicError');
const loadFarmsAndStakes: AnyActionEpic = (action$, state$) =>
  action$.pipe(
    ofType(loadFarmsAndStakesAction),
    withUserAnalyticsCredentials(state$),
    groupBy(([{ payload }]) => payload.provider),
    mergeMap(providerActions =>
      providerActions.pipe(
        switchMap(
          ([
            {
              payload: { accountPkh, provider }
            },
            userAnalyticsCredentials
          ]) =>
            from(getFarmsByProvider(provider)).pipe(
              switchMap(farms =>
                of(
                  loadFarmsByProviderActions.success({ data: farms, provider }),
                  ...farms.map(({ item: farm }) => loadSingleFarmStakeActions.submit({ farm, accountPkh }))
                )
              ),
              catchError(error => {
                loadFarmsAndStakesErrorHandler(error, userAnalyticsCredentials, provider);

                return of(loadFarmsByProviderActions.fail({ provider, error: getAxiosQueryErrorMessage(error) }));
              })
            )
        )
      )
    )
  );

export const farmsEpics = combineEpics(loadSingleFarmLastStake, loadFarmsByProvider, loadFarmsAndStakes);
