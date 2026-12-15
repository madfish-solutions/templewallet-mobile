import { useIsFocused } from '@react-navigation/native';
import { BigNumber } from 'bignumber.js';

import { APR_REFRESH_INTERVAL } from 'src/config/fixed-times';
import { dispatch } from 'src/store';
import { loadLiquidityBakingActions, loadLiquidityBakingStakeActions } from 'src/store/farms/actions';
import { useLiquidityBakingSelector, useLiquidityBakingStakeSelector } from 'src/store/farms/selectors';
import { useFiatToUsdRateSelector } from 'src/store/settings/settings-selectors';
import { useAccountAddressForTezos } from 'src/store/wallet/wallet-selectors';
import { atomicTokenAmountToFiat } from 'src/utils/fiat.utils';
import { useInterval } from 'src/utils/hooks/use-interval';
import { ZERO } from 'src/utils/number.util';

export const useLiquidityBakingFarm = () => {
  const isFocused = useIsFocused();
  const { data: farm, error } = useLiquidityBakingSelector();

  useInterval(
    () => {
      if (isFocused) {
        dispatch(loadLiquidityBakingActions.submit());
      }
    },
    APR_REFRESH_INTERVAL,
    [isFocused]
  );

  const apr = new BigNumber(farm?.apr ?? '');

  return { farm, error, netApr: apr.isFinite() ? apr : undefined };
};

export const useLiquidityBaking = () => {
  const accountPkh = useAccountAddressForTezos();
  const isFocused = useIsFocused();
  const { farm, error, netApr } = useLiquidityBakingFarm();
  const { data: stake } = useLiquidityBakingStakeSelector() ?? {};
  const fiatToUsdRate = useFiatToUsdRateSelector();

  useInterval(
    () => {
      if (accountPkh && isFocused) {
        dispatch(loadLiquidityBakingStakeActions.submit(accountPkh));
      }
    },
    APR_REFRESH_INTERVAL,
    [accountPkh, isFocused]
  );

  const depositInFiat =
    farm && stake !== undefined
      ? stake === null
        ? ZERO
        : farm.depositExchangeRate == null || fiatToUsdRate === undefined
        ? undefined
        : atomicTokenAmountToFiat(
            new BigNumber(stake),
            farm.stakedToken.metadata.decimals,
            farm.depositExchangeRate,
            fiatToUsdRate
          )
      : undefined;

  return {
    farm,
    error,
    stake: stake ?? undefined,
    depositInFiat: depositInFiat?.isFinite() ? depositInFiat : undefined,
    netApr
  };
};
