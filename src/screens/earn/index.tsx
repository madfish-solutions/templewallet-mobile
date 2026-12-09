import React, { FC } from 'react';
import { ScrollView } from 'react-native';

import { Divider } from 'src/components/divider/divider';
import { DeadEndBoundaryError } from 'src/components/error-boundary';
import { IconNameEnum } from 'src/components/icon/icon-name.enum';
import { useDelegationAndStakeStats } from 'src/hooks/use-delegation-and-stake-stats';
import { useLiquidityBaking } from 'src/hooks/use-liquidity-baking';
import { ScreensEnum } from 'src/navigator/enums/screens.enum';
import { useAssetExchangeRate } from 'src/store/settings/settings-selectors';
import { useAccountAddressForTezos } from 'src/store/wallet/wallet-selectors';
import { formatSize } from 'src/styles/format-size';
import { TEZ_TOKEN_SLUG } from 'src/token/data/tokens-metadata';
import { usePageAnalytic } from 'src/utils/analytics/use-analytics.hook';

import { OpportunityCategoryCard } from './opportunity-category-card';
import { PromoRewardsCard } from './promo-rewards-card';
import { EarnPageSelectors } from './selectors';

export const Earn: FC = () => {
  const accountPkh = useAccountAddressForTezos();
  const { depositInTez, rate: delegationRate } = useDelegationAndStakeStats();
  const tezFiatRate = useAssetExchangeRate(TEZ_TOKEN_SLUG);
  const hasNoDelegationDeposit = depositInTez?.isZero() === true;
  const delegationDepositInFiat =
    tezFiatRate !== undefined && tezFiatRate > 0 ? depositInTez?.times(tezFiatRate) : undefined;
  const { depositInFiat, netApr } = useLiquidityBaking();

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
        depositInFiat={delegationDepositInFiat}
        iconName={IconNameEnum.Database}
        rate={delegationRate}
        rateLabel={hasNoDelegationDeposit ? 'Max APR' : 'Net APY'}
        testID={EarnPageSelectors.DelegationCard}
      />
      <OpportunityCategoryCard
        title="Farming"
        screen={ScreensEnum.Farming}
        depositInFiat={depositInFiat}
        iconName={IconNameEnum.Data}
        rate={netApr}
        rateLabel="Net APR"
        testID={EarnPageSelectors.FarmingCard}
      />
      <Divider size={formatSize(16)} />
    </ScrollView>
  );
};
