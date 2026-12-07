import React, { memo } from 'react';
import { Text, View } from 'react-native';

import { LiquidityBakingFarm } from 'src/apis/liquidity-baking/types';
import { EarnOpportunityTokens } from 'src/components/earn-opportunity-tokens';
import { FormattedAmount } from 'src/components/formatted-amount';
import { HorizontalBorder } from 'src/components/horizontal-border';
import { useAssetAmount } from 'src/hooks/use-asset-amount.hook';
import { useEarnOpportunityTokens } from 'src/hooks/use-earn-opportunity-tokens';
import { UserStakeValueInterface } from 'src/interfaces/user-stake-value.interface';
import { formatOptionalPercentage } from 'src/utils/earn-opportunities/format.utils';

import { StatsItem } from './stats-item';
import { useDetailsCardStyles } from './styles';

interface DetailsCardProps {
  earnOpportunityItem: LiquidityBakingFarm;
  loading: boolean;
  stake?: UserStakeValueInterface;
}

export const DetailsCard = memo<DetailsCardProps>(({ earnOpportunityItem, loading, stake }) => {
  const { stakedToken, depositExchangeRate, apr } = earnOpportunityItem;
  const styles = useDetailsCardStyles();
  const tokens = useEarnOpportunityTokens(earnOpportunityItem);
  const { assetAmount: depositAmount, usdEquivalent: depositUsdEquivalent } = useAssetAmount(
    stake?.depositAmountAtomic ?? '0',
    stakedToken.metadata.decimals,
    depositExchangeRate
  );
  const depositTokenSymbol = tokens.stakeTokens.length === 1 ? stakedToken.metadata.symbol : 'Shares';

  return (
    <View style={styles.root}>
      <View style={styles.title}>
        <EarnOpportunityTokens {...tokens} />
        <Text style={styles.aprLabel}>APR: {formatOptionalPercentage(apr ?? undefined, '-')}</Text>
      </View>
      <HorizontalBorder style={styles.titleBorder} />
      <View style={styles.statsRow}>
        <StatsItem
          loading={loading}
          title="Your deposit:"
          value={<FormattedAmount amount={depositAmount} style={styles.statsValue} symbol={depositTokenSymbol} />}
          usdEquivalent={depositUsdEquivalent}
        />
      </View>
    </View>
  );
});
