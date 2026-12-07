import { useIsFocused } from '@react-navigation/native';
import useSWR from 'swr';

import { fetchBaker } from 'src/apis/baking-bad';
import { DELEGATION_MAX_APR } from 'src/config/earn-opportunities';
import { APR_REFRESH_INTERVAL, SELECTED_BAKER_SYNC_INTERVAL } from 'src/config/fixed-times';
import { useSelectedRpcUrlSelector } from 'src/store/settings/settings-selectors';
import { useAccountAddressForTezos } from 'src/store/wallet/wallet-selectors';
import { TEZ_TOKEN_DECIMALS } from 'src/token/data/tokens-metadata';
import { ZERO } from 'src/utils/number.util';
import { mutezToTz } from 'src/utils/tezos.util';

import { useReadOnlyTezosToolkit } from './use-read-only-tezos-toolkit.hook';

export const useDelegationAndStakeStats = () => {
  const address = useAccountAddressForTezos();
  const rpcUrl = useSelectedRpcUrlSelector();
  const { rpc } = useReadOnlyTezosToolkit();
  const isFocused = useIsFocused();

  const { data: position } = useSWR(
    address ? ['delegation-and-stake', address, rpcUrl] : null,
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

  if (!position) {
    return {};
  }

  const { total, staked } = position;
  const depositInTez = mutezToTz(total, TEZ_TOKEN_DECIMALS);

  if (total.isZero()) {
    return { depositInTez, rate: DELEGATION_MAX_APR };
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
};
