import { getAccountAddressForTezos } from 'src/utils/account.utils';
import { getSelectedAccountFromWallet } from 'src/utils/get-selected-account-from-wallet.util.ts';

import { useSelector } from '../selector';

export const useLiquidityBakingSelector = () => useSelector(({ farms }) => farms.liquidityBaking);

export const useLiquidityBakingStakeSelector = () =>
  useSelector(({ farms, wallet }) => {
    const address = getAccountAddressForTezos(getSelectedAccountFromWallet(wallet));

    return address ? farms.stakes[address] : undefined;
  });
