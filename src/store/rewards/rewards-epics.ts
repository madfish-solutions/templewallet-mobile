import { BigNumber } from 'bignumber.js';
import { combineEpics } from 'redux-observable';
import { from, of } from 'rxjs';
import { catchError, map, mergeMap, switchMap, withLatestFrom } from 'rxjs/operators';
import { ofType, toPayload } from 'ts-action-operators';

import { tzktApi } from 'src/api.service';
import { TzktTokenTransfer } from 'src/interfaces/tzkt/token-transfer.interface';
import type { AnyActionEpic } from 'src/store/types';
import { TEMPLE_TOKEN_METADATA } from 'src/token/data/tokens-metadata';
import { getAxiosQueryErrorMessage } from 'src/utils/get-axios-query-error-message';
import { ZERO } from 'src/utils/number.util';
import { mutezToTz } from 'src/utils/tezos.util';

import { loadBakeryRewardsStatsActions, loadTkeyRewardsStatsActions } from './rewards-actions';
import { TkeyRewardsStats } from './rewards-state';

const TEMPLE_REWARDS_PAYOUT_ADDRESS = 'tz1N7mkPWedKcMPHt9tgiA4SstDHS4L6LKKQ';
const TEMPLE_BAKERY_PAYOUT_ADDRESS = 'tz1iL3Vq6iLy7FxZxMDVHZmnFa5nzSQ7sioX';
const TZKT_MAX_QUERY_ITEMS_LIMIT = 10_000;

const loadTkeyPayoutsStats$ = (
  payoutAddress: string,
  recipientAddress: string,
  currentStats: TkeyRewardsStats | nullish
) =>
  from(
    tzktApi.get<TzktTokenTransfer[]>('/tokens/transfers', {
      params: {
        'sort.desc': 'id',
        to: recipientAddress,
        from: payoutAddress,
        limit: TZKT_MAX_QUERY_ITEMS_LIMIT,
        'token.contract': TEMPLE_TOKEN_METADATA.address,
        'token.tokenId': TEMPLE_TOKEN_METADATA.id,
        ...(currentStats?.lastTransferTs ? { 'timestamp.gt': currentStats.lastTransferTs } : {})
      }
    })
  ).pipe(
    map(({ data: transfers }): TkeyRewardsStats => {
      const newestTransfer = transfers.at(0);

      return {
        total: mutezToTz(
          transfers.reduce((sum, transfer) => sum.plus(transfer.amount), ZERO),
          TEMPLE_TOKEN_METADATA.decimals
        )
          .plus(currentStats?.total ?? ZERO)
          .toFixed(),
        lastAmount: newestTransfer
          ? mutezToTz(new BigNumber(newestTransfer.amount), TEMPLE_TOKEN_METADATA.decimals).toFixed()
          : currentStats?.lastAmount,
        lastTransferTs: newestTransfer?.timestamp ?? currentStats?.lastTransferTs
      };
    })
  );

const loadTkeyRewardsStatsEpic: AnyActionEpic = (action$, state$) =>
  action$.pipe(
    ofType(loadTkeyRewardsStatsActions.submit),
    toPayload(),
    withLatestFrom(state$),
    switchMap(([rewardsAddress, state]) =>
      loadTkeyPayoutsStats$(TEMPLE_REWARDS_PAYOUT_ADDRESS, rewardsAddress, state.rewards.tkeyStats.data).pipe(
        map(stats => loadTkeyRewardsStatsActions.success(stats)),
        catchError((error: unknown) => {
          console.error('Failed to load TKEY rewards stats:', error);

          return of(loadTkeyRewardsStatsActions.fail(getAxiosQueryErrorMessage(error)));
        })
      )
    )
  );

const loadBakeryRewardsStatsEpic: AnyActionEpic = (action$, state$) =>
  action$.pipe(
    ofType(loadBakeryRewardsStatsActions.submit),
    toPayload(),
    withLatestFrom(state$),
    mergeMap(([tezosAddress, state]) =>
      loadTkeyPayoutsStats$(
        TEMPLE_BAKERY_PAYOUT_ADDRESS,
        tezosAddress,
        state.rewards.bakeryStats[tezosAddress]?.data
      ).pipe(
        map(stats => loadBakeryRewardsStatsActions.success({ tezosAddress, stats })),
        catchError((error: unknown) => {
          console.error('Failed to load Temple Bakery rewards stats:', error);

          return of(loadBakeryRewardsStatsActions.fail({ tezosAddress, error: getAxiosQueryErrorMessage(error) }));
        })
      )
    )
  );

export const rewardsEpics = combineEpics(loadTkeyRewardsStatsEpic, loadBakeryRewardsStatsEpic);
