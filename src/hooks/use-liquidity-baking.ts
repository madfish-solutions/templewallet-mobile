import { useIsFocused } from '@react-navigation/native';
import { BigNumber } from 'bignumber.js';

import { APR_REFRESH_INTERVAL } from 'src/config/fixed-times';
import { dispatch } from 'src/store';
import { loadLiquidityBakingActions } from 'src/store/farms/actions';
import { useLiquidityBakingSelector, useLiquidityBakingStakeSelector } from 'src/store/farms/selectors';
import { useAccountAddressForTezos } from 'src/store/wallet/wallet-selectors';
import { atomicTokenAmountToFiat } from 'src/utils/fiat.utils';
import { useInterval } from 'src/utils/hooks/use-interval';
import { ZERO } from 'src/utils/number.util';

export const useLiquidityBaking = () => {
  const accountPkh = useAccountAddressForTezos();
  const isFocused = useIsFocused();
  const { data: farm, error } = useLiquidityBakingSelector();
  const { data: stake } = useLiquidityBakingStakeSelector() ?? {};

  useInterval(
    () => {
      if (accountPkh && isFocused) {
        dispatch(loadLiquidityBakingActions.submit(accountPkh));
      }
    },
    APR_REFRESH_INTERVAL,
    [accountPkh, isFocused]
  );

  const depositInUsd =
    farm && stake !== undefined
      ? stake === null
        ? ZERO
        : farm.depositExchangeRate == null
        ? undefined
        : atomicTokenAmountToFiat(
            new BigNumber(stake.depositAmountAtomic ?? ZERO),
            farm.stakedToken.metadata.decimals,
            farm.depositExchangeRate
          )
      : undefined;

  const apr = new BigNumber(farm?.apr ?? '');

  return { farm, error, stake: stake ?? undefined, depositInUsd, netApr: apr.isFinite() ? apr : undefined };
};
