import type { default as BigNumber } from 'bignumber.js';
import React, { memo } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';

import { Divider } from 'src/components/divider/divider';
import { HorizontalBorder } from 'src/components/horizontal-border';
import { Icon } from 'src/components/icon/icon';
import { IconNameEnum } from 'src/components/icon/icon-name.enum';
import { IconV2 } from 'src/components/icon-v2';
import { IconNameV2Enum } from 'src/components/icon-v2/icon-name.enum';
import { OptionalFormattedAmount } from 'src/components/optional-formatted-amount';
import { PERCENTAGE_DECIMALS } from 'src/config/earn-opportunities';
import { layoutScale } from 'src/config/styles';
import { TestIdProps } from 'src/interfaces/test-id.props';
import { ScreensEnum } from 'src/navigator/enums/screens.enum';
import { useNavigateToScreen } from 'src/navigator/hooks/use-navigation.hook';
import { formatSize } from 'src/styles/format-size';
import { formatOptionalPercentage } from 'src/utils/earn-opportunities/format.utils';
import { formatAssetAmount } from 'src/utils/number.util';
import { setTestID } from 'src/utils/test-id.utils';

import { useOpportunityCategoryCardStyles } from './styles';

interface OpportunityCategoryCardProps extends TestIdProps {
  title: string;
  subtitle?: string;
  screen: ScreensEnum.Farming | ScreensEnum.Delegation;
  description?: string;
  depositAmount?: BigNumber;
  iconName: IconNameEnum;
  rate?: BigNumber;
  rateLabel: 'Max APR' | 'Net APR' | 'Net APY';
}

export const OpportunityCategoryCard = memo<OpportunityCategoryCardProps>(
  ({ title, subtitle, screen, description, depositAmount, iconName, rate, rateLabel, testID }) => {
    const navigateToScreen = useNavigateToScreen();
    const styles = useOpportunityCategoryCardStyles();
    const isDelegation = screen === ScreensEnum.Delegation;
    const labelStyle = [styles.statsItemLabel, isDelegation && styles.delegationStatsLabel];
    const valueStyle = [styles.statsItemValue, isDelegation && styles.delegationStatsValue];
    const formattedRate =
      isDelegation && rate ? `${rate.decimalPlaces(PERCENTAGE_DECIMALS).toFixed()}%` : formatOptionalPercentage(rate);

    return (
      <TouchableOpacity
        accessibilityRole="button"
        style={[styles.root, isDelegation ? styles.delegationCard : styles.farmingCard]}
        onPress={() => navigateToScreen({ screen })}
        {...setTestID(testID)}
      >
        <View style={[styles.title, isDelegation && styles.delegationTitle]}>
          <Icon size={formatSize(16)} name={iconName} />
          <Divider size={formatSize(8)} />
          <View style={styles.titleContent}>
            <Text style={[styles.titleText, isDelegation && styles.delegationTitleText]}>{title}</Text>
            {subtitle !== undefined && <Text style={styles.statsItemLabel}>{subtitle}</Text>}
          </View>
          {isDelegation ? (
            <IconV2 name={IconNameV2Enum.ChevronRight} size={16} />
          ) : (
            <Icon name={IconNameEnum.ChevronRight} size={formatSize(24)} />
          )}
        </View>
        <Divider size={formatSize(8)} />
        {isDelegation ? (
          <View style={styles.delegationSeparator}>
            <HorizontalBorder width={0.5 * layoutScale} />
          </View>
        ) : (
          <HorizontalBorder />
        )}
        <Divider size={formatSize(8)} />
        <View style={[styles.footer, isDelegation && styles.delegationFooter]}>
          {description !== undefined ? (
            <Text style={styles.description}>{description}</Text>
          ) : (
            <View style={styles.leftStatsItem}>
              <Text style={labelStyle}>Current deposit amount:</Text>
              <Divider size={formatSize(2)} />
              {isDelegation ? (
                <Text style={valueStyle}>
                  {depositAmount?.isFinite() ? `${formatAssetAmount(depositAmount, 2, true)}$` : '---'}
                </Text>
              ) : (
                <OptionalFormattedAmount
                  amount={depositAmount}
                  isDollarValue
                  fiatSymbol="USD"
                  hideApproximateSign
                  style={valueStyle}
                />
              )}
            </View>
          )}
          <View style={styles.rightStatsItem}>
            <Text style={labelStyle}>{rateLabel}:</Text>
            <Divider size={formatSize(2)} />
            <Text style={valueStyle}>{formattedRate}</Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  }
);
