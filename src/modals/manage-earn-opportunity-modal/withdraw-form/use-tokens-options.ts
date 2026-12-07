import type { default as BigNumber } from 'bignumber.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { catchError, from, of } from 'rxjs';

import { calculateUnstakeParams } from 'src/apis/liquidity-baking';
import { LiquidityBakingFarm } from 'src/apis/liquidity-baking/types';
import { useEarnOpportunityTokens } from 'src/hooks/use-earn-opportunity-tokens';
import { useSlippageSelector } from 'src/store/settings/settings-selectors';
import { showErrorToastByError } from 'src/toast/error-toast.utils';
import { useAnalytics } from 'src/utils/analytics/use-analytics.hook';
import { AnalyticsError } from 'src/utils/error-analytics-data.utils';
import { isDefined } from 'src/utils/is-defined';

import { WithdrawTokenOption } from './use-withdraw-formik';

export const useTokensOptions = (earnOpportunityItem: LiquidityBakingFarm, lpAmount?: BigNumber) => {
  const { stakeTokens } = useEarnOpportunityTokens(earnOpportunityItem);
  const { trackErrorEvent } = useAnalytics();
  const [atomicAmounts, setAtomicAmounts] = useState<(BigNumber | undefined)[]>();
  const prevLpAmountRef = useRef(lpAmount);
  const slippageTolerance = useSlippageSelector();

  useEffect(() => {
    const prevLpAmount = prevLpAmountRef.current;
    prevLpAmountRef.current = lpAmount;
    const emptyAmounts = earnOpportunityItem.tokens.map(() => undefined);

    if (!isDefined(lpAmount) || lpAmount.isZero()) {
      setAtomicAmounts(emptyAmounts);

      return;
    }

    if (!lpAmount.isEqualTo(prevLpAmount ?? 0)) {
      setAtomicAmounts(emptyAmounts);
    }

    const tokensIndexes = earnOpportunityItem.tokens.map((_, index) => index);
    const subscription = from(
      calculateUnstakeParams(tokensIndexes, lpAmount, slippageTolerance).then(params =>
        params.map(({ outputAfterFeeAtomic }) => outputAfterFeeAtomic)
      )
    )
      .pipe(
        catchError(error => {
          showErrorToastByError(error);

          const internalError = error instanceof AnalyticsError ? error.error : error;
          const additionalProperties = error instanceof AnalyticsError ? error.additionalProperties : {};
          trackErrorEvent('UseTokensOptionsError', internalError, [], {
            topLevelInput: {
              lpAmount: lpAmount?.toFixed(),
              tokensIndexes,
              slippageTolerance,
              earnOpportunityItem
            },
            ...additionalProperties
          });

          return of(undefined);
        })
      )
      .subscribe(value => setAtomicAmounts(value));

    return () => subscription.unsubscribe();
  }, [earnOpportunityItem, lpAmount, slippageTolerance, trackErrorEvent]);

  const options = useMemo(() => {
    return stakeTokens.reduce<WithdrawTokenOption[]>((acc, token, index) => {
      const amount = atomicAmounts?.[index];
      if (!isDefined(amount) || amount.gt(0)) {
        acc.push({ token, amount: amount ?? undefined });
      }

      return acc;
    }, []);
  }, [stakeTokens, atomicAmounts]);

  return options;
};
