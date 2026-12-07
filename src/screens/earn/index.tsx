import React, { FC } from 'react';
import { ScrollView } from 'react-native';

import { ButtonSmallSecondary } from 'src/components/button/button-small/button-small-secondary/button-small-secondary';
import { Divider } from 'src/components/divider/divider';
import { DeadEndBoundaryError } from 'src/components/error-boundary';
import { IconNameEnum } from 'src/components/icon/icon-name.enum';
import { useDelegationAndStakeStats } from 'src/hooks/use-delegation-and-stake-stats';
import { useLiquidityBaking } from 'src/hooks/use-liquidity-baking';
import { ScreensEnum } from 'src/navigator/enums/screens.enum';
import { useNavigateToScreen } from 'src/navigator/hooks/use-navigation.hook';
import { useUsdToTokenRates } from 'src/store/currency/currency-selectors';
import { useAccountAddressForTezos } from 'src/store/wallet/wallet-selectors';
import { formatSize } from 'src/styles/format-size';
import { TEZ_TOKEN_SLUG } from 'src/token/data/tokens-metadata';
import { usePageAnalytic } from 'src/utils/analytics/use-analytics.hook';

import { OpportunityCategoryCard } from './opportunity-category-card';
import { PromoRewardsCard } from './promo-rewards-card';
import { EarnPageSelectors } from './selectors';

export const Earn: FC = () => {
  const accountPkh = useAccountAddressForTezos();
  const navigateToScreen = useNavigateToScreen();
  const { depositInTez, rate: delegationRate } = useDelegationAndStakeStats();
  const { [TEZ_TOKEN_SLUG]: tezUsdRate } = useUsdToTokenRates();
  const hasNoDelegationDeposit = depositInTez?.isZero() === true;
  const delegationDepositInUsd = tezUsdRate > 0 ? depositInTez?.times(tezUsdRate) : undefined;
  const { depositInUsd, netApr } = useLiquidityBaking();

  usePageAnalytic(ScreensEnum.Earn);

  if (!accountPkh) {
    throw new DeadEndBoundaryError();
  }

  return (
    <ScrollView>
      <Divider size={formatSize(8)} />
      <PromoRewardsCard />
      <OpportunityCategoryCard
        title="Delegation & Stake"
        screen={ScreensEnum.Delegation}
        description={hasNoDelegationDeposit ? 'Earn rewards for contributing to network security.' : undefined}
        depositAmount={delegationDepositInUsd}
        iconName={IconNameEnum.Database}
        rate={delegationRate}
        rateLabel={hasNoDelegationDeposit ? 'Max APR' : 'Net APY'}
        testID={EarnPageSelectors.DelegationCard}
      />
      <OpportunityCategoryCard
        title="Farming"
        subtitle="Liquidity Baking"
        screen={ScreensEnum.Farming}
        depositAmount={depositInUsd}
        iconName={IconNameEnum.Data}
        rate={netApr}
        rateLabel="Net APR"
        testID={EarnPageSelectors.FarmingCard}
      />
      <ButtonSmallSecondary
        title="Withdraw previous deposits"
        marginTop={formatSize(8)}
        marginLeft={formatSize(16)}
        onPress={() => navigateToScreen({ screen: ScreensEnum.PreviousEarnDeposits })}
      />
      <Divider size={formatSize(16)} />
    </ScrollView>
  );
};
