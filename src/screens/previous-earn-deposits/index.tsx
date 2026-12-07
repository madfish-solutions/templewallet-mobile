import { useIsFocused } from '@react-navigation/native';
import { BigNumber } from 'bignumber.js';
import React, { FC } from 'react';
import { ActivityIndicator, ScrollView } from 'react-native';

import { DataPlaceholder } from 'src/components/data-placeholder/data-placeholder';
import { Divider } from 'src/components/divider/divider';
import { APR_REFRESH_INTERVAL } from 'src/config/fixed-times';
import { EarnOpportunityTypeEnum } from 'src/enums/earn-opportunity-type.enum';
import { FarmsProviderEnum } from 'src/enums/farms-provider.enum';
import { UserStakeValueInterface } from 'src/interfaces/user-stake-value.interface';
import { ScreensEnum } from 'src/navigator/enums/screens.enum';
import { dispatch } from 'src/store';
import { loadFarmsAndStakesAction } from 'src/store/farms/actions';
import {
  useFarmsByProviderSelector,
  useFarmsStakesLoadingSelector,
  useLastFarmsStakes
} from 'src/store/farms/selectors';
import { loadAllSavingsAndStakesAction } from 'src/store/savings/actions';
import {
  useSavingsItems,
  useSavingsItemsErrorSelector,
  useSavingsItemsLoadingSelector,
  useSavingsStakes,
  useSavingsStakesLoadingSelector
} from 'src/store/savings/selectors';
import { useAccountAddressForTezos } from 'src/store/wallet/wallet-selectors';
import { formatSize } from 'src/styles/format-size';
import { usePageAnalytic } from 'src/utils/analytics/use-analytics.hook';
import { useInterval } from 'src/utils/hooks/use-interval';

import { FarmItem } from '../farming/farm-item';

import { SavingsItemCard } from './savings-item-card';

const hasDeposit = (stake: UserStakeValueInterface | undefined): boolean =>
  new BigNumber(stake?.depositAmountAtomic ?? 0).isGreaterThan(0);

export const PreviousEarnDeposits: FC = () => {
  const accountPkh = useAccountAddressForTezos();
  const isFocused = useIsFocused();
  const provider = FarmsProviderEnum.Quipuswap;
  const { data: farms, isLoading: farmsLoading, error: farmsError } = useFarmsByProviderSelector(provider);
  const farmsStakes = useLastFarmsStakes();
  const farmsStakesLoading = useFarmsStakesLoadingSelector();
  const savings = useSavingsItems();
  const savingsLoading = useSavingsItemsLoadingSelector();
  const savingsError = useSavingsItemsErrorSelector();
  const savingsStakes = useSavingsStakes();
  const savingsStakesLoading = useSavingsStakesLoadingSelector();

  usePageAnalytic(ScreensEnum.PreviousEarnDeposits);

  useInterval(
    () => {
      if (accountPkh && isFocused) {
        dispatch(loadFarmsAndStakesAction({ accountPkh, provider }));
        dispatch(loadAllSavingsAndStakesAction(accountPkh));
      }
    },
    APR_REFRESH_INTERVAL,
    [accountPkh, isFocused]
  );

  const farmsWithDeposits = farms.filter(
    ({ item }) => item.type === EarnOpportunityTypeEnum.STABLESWAP && hasDeposit(farmsStakes[item.contractAddress])
  );
  const savingsWithDeposits = savings.filter(item => hasDeposit(savingsStakes[item.contractAddress]));
  const isLoading = farmsLoading || farmsStakesLoading || savingsLoading || savingsStakesLoading;

  return (
    <ScrollView>
      <Divider size={formatSize(8)} />
      {farmsWithDeposits.map(({ item }) => (
        <FarmItem key={item.id} farm={item} lastStakeRecord={farmsStakes[item.contractAddress]} />
      ))}
      {savingsWithDeposits.map(item => (
        <SavingsItemCard key={item.id} item={item} lastStakeRecord={savingsStakes[item.contractAddress]} />
      ))}
      {isLoading && <ActivityIndicator size="large" />}
      {(farmsError !== undefined || savingsError !== undefined) && (
        <DataPlaceholder text="Could not load all previous deposits." />
      )}
      {!isLoading &&
        farmsError === undefined &&
        savingsError === undefined &&
        farmsWithDeposits.length === 0 &&
        savingsWithDeposits.length === 0 && <DataPlaceholder text="You have no previous deposits." />}
      <Divider size={formatSize(16)} />
    </ScrollView>
  );
};
