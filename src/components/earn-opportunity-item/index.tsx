import type { default as BigNumber } from 'bignumber.js';
import React, { memo } from 'react';
import { Text, View } from 'react-native';

import { LiquidityBakingFarm } from 'src/apis/liquidity-baking/types';
import { Bage } from 'src/components/bage/bage';
import { Button } from 'src/components/button/button';
import { Divider } from 'src/components/divider/divider';
import { EarnOpportunityTokens } from 'src/components/earn-opportunity-tokens';
import { HorizontalBorder } from 'src/components/horizontal-border';
import { Icon } from 'src/components/icon/icon';
import { IconNameEnum } from 'src/components/icon/icon-name.enum';
import { OptionalFormattedAmount } from 'src/components/optional-formatted-amount';
import { useEarnOpportunityTokens } from 'src/hooks/use-earn-opportunity-tokens';
import { formatSize } from 'src/styles/format-size';
import { SECONDS_IN_DAY } from 'src/utils/date.utils';
import { formatOptionalPercentage } from 'src/utils/earn-opportunities/format.utils';

import { EarnOpportunityItemSelectors } from './selectors';
import { useButtonPrimaryStyleConfig, useButtonSecondaryStyleConfig, useEarnOpportunityItemStyles } from './styles';

interface Props {
  item: LiquidityBakingFarm;
  hasDeposit: boolean;
  navigateToOpportunity: EmptyFn;
  depositInUsd?: BigNumber;
}

export const EarnOpportunityItem = memo<Props>(({ item, hasDeposit, navigateToOpportunity, depositInUsd }) => {
  const { apr, vestingPeriodSeconds, id, contractAddress } = item;
  const styles = useEarnOpportunityItemStyles();
  const buttonPrimaryStylesConfig = useButtonPrimaryStyleConfig();
  const buttonSecondaryStylesConfig = useButtonSecondaryStyleConfig();
  const { stakeTokens, rewardToken } = useEarnOpportunityTokens(item);

  return (
    <View style={[styles.root, styles.mb16]}>
      <View style={styles.bageContainer}>
        {Number(vestingPeriodSeconds) > SECONDS_IN_DAY && (
          <Bage text="Long-Term Farm" style={styles.bage} textStyle={styles.bageText} />
        )}
      </View>
      <View style={styles.mainContent}>
        <View style={[styles.tokensContainer, styles.row]}>
          <EarnOpportunityTokens stakeTokens={stakeTokens} rewardToken={rewardToken} />
          <View>
            <Text style={styles.aprText}>Net APR: {formatOptionalPercentage(apr ?? undefined)}</Text>
            <View style={styles.earnSource}>
              <View style={styles.liquidityBakingIconWrapper}>
                <Icon size={formatSize(6)} name={IconNameEnum.LiquidityBakingLogo} />
              </View>
              <Text style={styles.attributeTitle}>Liquidity Baking</Text>
            </View>
          </View>
        </View>

        <HorizontalBorder />
        <Divider size={formatSize(8)} />

        <View style={styles.mb16}>
          <Text style={styles.depositLabel}>Your deposit:</Text>
          <OptionalFormattedAmount isDollarValue fiatSymbol="USD" amount={depositInUsd} style={styles.depositValue} />
        </View>

        <Button
          title={hasDeposit ? 'MANAGE' : 'START FARMING'}
          isFullWidth
          onPress={navigateToOpportunity}
          styleConfig={hasDeposit ? buttonSecondaryStylesConfig : buttonPrimaryStylesConfig}
          testID={
            hasDeposit ? EarnOpportunityItemSelectors.ManageButton : EarnOpportunityItemSelectors.StartFarmingButton
          }
          testIDProperties={{ id, contractAddress }}
        />
      </View>
    </View>
  );
});
