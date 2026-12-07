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

export const useFarm = (id: string, contractAddress: string) =>
  useSelector(({ farms }) =>
    farms.allFarms[FarmsProviderEnum.LiquidityBaking].data.find(
      ({ item }) => item.id === id && item.contractAddress === contractAddress
    )
  );

export const useFarmStakeSelector = (farmAddress: string): UserStakeValueInterface | undefined =>
  useFarmStakeStateSelector(farmAddress)?.data ?? undefined;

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
