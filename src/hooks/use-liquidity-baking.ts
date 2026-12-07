import { useIsFocused } from '@react-navigation/native';
import { BigNumber } from 'bignumber.js';

import { APR_REFRESH_INTERVAL } from 'src/config/fixed-times';
import { FarmsProviderEnum } from 'src/enums/farms-provider.enum';
import { dispatch } from 'src/store';
import { loadLiquidityBakingAndStakeAction } from 'src/store/farms/actions';
import { useFarmStakeStateSelector, useFarmsByProviderSelector } from 'src/store/farms/selectors';
import { useAccountAddressForTezos } from 'src/store/wallet/wallet-selectors';
import { atomicTokenAmountToFiat } from 'src/utils/fiat.utils';
import { useInterval } from 'src/utils/hooks/use-interval';
import { ZERO } from 'src/utils/number.util';

export const useLiquidityBaking = () => {
  const accountPkh = useAccountAddressForTezos();
  const isFocused = useIsFocused();
  const provider = FarmsProviderEnum.LiquidityBaking;
  const { data, error } = useFarmsByProviderSelector(provider);
  const farm = data[0]?.item;
  const { data: stake } = useFarmStakeStateSelector(farm?.contractAddress) ?? {};

  useInterval(
    () => {
      if (accountPkh && isFocused) {
        dispatch(loadLiquidityBakingAndStakeAction(accountPkh));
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
