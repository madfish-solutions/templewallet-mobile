import { useMemo } from 'react';

import { FarmsProviderEnum } from 'src/enums/farms-provider.enum';
import { UserStakeValueInterface } from 'src/interfaces/user-stake-value.interface';
import { getAccountAddressForTezos } from 'src/utils/account.utils';
import { nullableEntityWasLoading } from 'src/utils/earn-opportunities/store.utils';
import { getSelectedAccountFromWallet } from 'src/utils/get-selected-account-from-wallet.util.ts';

import { useSelector } from '../selector';

export const useFarmsByProviderSelector = (provider: FarmsProviderEnum) =>
  useSelector(({ farms }) => farms.allFarms[provider]);

export const useFarmStakeStateSelector = (farmAddress: string | undefined) =>
  useSelector(({ farms, wallet }) => {
    const address = getAccountAddressForTezos(getSelectedAccountFromWallet(wallet));

    return address && farmAddress ? farms.stakes[address]?.[farmAddress] : undefined;
  });

export const useFarm = (id: string, contractAddress: string) => {
  const allFarms = useSelector(({ farms }) => farms.allFarms);

  return useMemo(() => {
    const sameContractFarms = Object.values(allFarms)
      .map(({ data }) => data)
      .flat()
      .filter(({ item }) => item.contractAddress === contractAddress);

    // IDs of the same farms from Quipuswap API may differ
    if (sameContractFarms.length === 1) {
      return sameContractFarms[0];
    }

    return sameContractFarms.find(({ item }) => item.id === id);
  }, [allFarms, id, contractAddress]);
};

export const useFarmStakeSelector = (farmAddress: string): UserStakeValueInterface | undefined =>
  useFarmStakeStateSelector(farmAddress)?.data ?? undefined;

export const useLastFarmsStakes = () => {
  const rawStakes = useSelector(({ farms, wallet }) => {
    const selectedTezosAddress = getAccountAddressForTezos(getSelectedAccountFromWallet(wallet));

    return selectedTezosAddress ? farms.stakes[selectedTezosAddress] : undefined;
  });

  return useMemo(
    () => Object.fromEntries(Object.entries(rawStakes ?? {}).map(([key, { data }]) => [key, data ?? undefined])),
    [rawStakes]
  );
};

export const useFarmsStakesLoadingSelector = () =>
  useSelector(({ farms, wallet }) => {
    const selectedTezosAddress = getAccountAddressForTezos(getSelectedAccountFromWallet(wallet));
    const accountStakes = selectedTezosAddress ? farms.stakes[selectedTezosAddress] ?? {} : {};

    return Object.values(accountStakes).some(({ isLoading }) => isLoading);
  });

export const useFarmStakeLoadingSelector = (farmAddress: string) =>
  useSelector(({ farms, wallet }) => {
    const selectedTezosAddress = getAccountAddressForTezos(getSelectedAccountFromWallet(wallet));
    const accountStakes = selectedTezosAddress ? farms.stakes[selectedTezosAddress] ?? {} : {};

    return accountStakes[farmAddress]?.isLoading ?? false;
  });

export const useFarmStakeWasLoadingSelector = (farmAddress: string) =>
  useSelector(({ farms, wallet }) => {
    const selectedTezosAddress = getAccountAddressForTezos(getSelectedAccountFromWallet(wallet));

    return nullableEntityWasLoading(
      selectedTezosAddress ? farms.stakes[selectedTezosAddress]?.[farmAddress] : undefined
    );
  });
