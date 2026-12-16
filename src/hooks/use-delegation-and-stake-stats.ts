import { useIsFocused } from '@react-navigation/native';
import { BigNumber } from 'bignumber.js';
import { useMemo } from 'react';
import useSWR from 'swr';

import { fetchBaker } from 'src/apis/baking-bad';
import { APR_REFRESH_INTERVAL, SELECTED_BAKER_SYNC_INTERVAL } from 'src/config/fixed-times';
import { delegationApy } from 'src/config/general';
import { useAccountAddressForTezos } from 'src/store/wallet/wallet-selectors';
import { TEZ_TOKEN_DECIMALS } from 'src/token/data/tokens-metadata';
import { ZERO } from 'src/utils/number.util';
import { mutezToTz } from 'src/utils/tezos.util';

import { useReadOnlyTezosToolkit } from './use-read-only-tezos-toolkit.hook';

export const useDelegationAndStakeStats = () => {
  const address = useAccountAddressForTezos();
  const { rpc } = useReadOnlyTezosToolkit();
  const isFocused = useIsFocused();

  const { data: position } = useSWR(
    address ? ['delegation-and-stake', address] : null,
    async ([, accountPkh]) => {
      const delegate = await rpc.getDelegate(accountPkh);

      if (!delegate) {
        return { delegate, total: ZERO, staked: ZERO };
      }

      const [total, staked] = await Promise.all([rpc.getFullBalance(accountPkh), rpc.getStakedBalance(accountPkh)]);

      return { delegate, total, staked };
    },
    { refreshInterval: isFocused ? SELECTED_BAKER_SYNC_INTERVAL : 0 }
  );
  const { data: baker } = useSWR(
    position?.delegate ? ['earn-baker', position.delegate] : null,
    ([, delegate]) => fetchBaker(delegate),
    { refreshInterval: isFocused ? APR_REFRESH_INTERVAL : 0 }
  );

  return useMemo(() => {
    if (!position) {
      return {};
    }

    const { total, staked } = position;
    const depositInTez = mutezToTz(total, TEZ_TOKEN_DECIMALS);

    if (total.isZero()) {
      return { depositInTez, rate: new BigNumber(delegationApy) };
    }

    if (!baker || !total.isPositive() || !staked.isFinite()) {
      return { depositInTez };
    }

    const netApy = total
      .minus(staked)
      .times(baker.delegation.enabled ? baker.delegation.estimatedApy : 0)
      .plus(staked.times(baker.staking.enabled ? baker.staking.estimatedApy : 0))
      .dividedBy(total)
      .times(100);

    return { depositInTez, rate: netApy.isFinite() ? netApy : undefined };
  }, [position, baker]);
};
