import type { default as BigNumber } from 'bignumber.js';
import React, { memo } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';

import { Divider } from 'src/components/divider/divider';
import { EarnCardSeparator } from 'src/components/earn-card-separator';
import { Icon } from 'src/components/icon/icon';
import { IconNameEnum } from 'src/components/icon/icon-name.enum';
import { IconV2 } from 'src/components/icon-v2';
import { IconNameV2Enum } from 'src/components/icon-v2/icon-name.enum';
import { OptionalFormattedAmount } from 'src/components/optional-formatted-amount';
import { PERCENTAGE_DECIMALS } from 'src/config/earn-opportunities';
import { TestIdProps } from 'src/interfaces/test-id.props';
import { ScreensEnum } from 'src/navigator/enums/screens.enum';
import { useNavigateToScreen } from 'src/navigator/hooks/use-navigation.hook';
import { formatSize } from 'src/styles/format-size';
import { formatOptionalPercentage } from 'src/utils/earn-opportunities/format.utils';
import { setTestID } from 'src/utils/test-id.utils';

import { useOpportunityCategoryCardStyles } from './styles';

interface OpportunityCategoryCardProps extends TestIdProps {
  title: string;
  screen: ScreensEnum.Farming | ScreensEnum.Delegation;
  description?: string;
  depositInFiat?: BigNumber;
  iconName: IconNameEnum;
  rate?: BigNumber;
  rateLabel: 'Max APR' | 'Net APR' | 'Net APY';
}

export const OpportunityCategoryCard = memo<OpportunityCategoryCardProps>(
  ({ title, screen, description, depositInFiat, iconName, rate, rateLabel, testID }) => {
    const navigateToScreen = useNavigateToScreen();
    const styles = useOpportunityCategoryCardStyles();
    const isDelegation = screen === ScreensEnum.Delegation;
    const formattedRate =
      isDelegation && rate ? `${rate.decimalPlaces(PERCENTAGE_DECIMALS).toFixed()}%` : formatOptionalPercentage(rate);

    return (
      <TouchableOpacity
        accessibilityRole="button"
        style={styles.root}
        onPress={() => navigateToScreen({ screen })}
        {...setTestID(testID)}
      >
        <View style={styles.title}>
          <Icon size={formatSize(16)} name={iconName} />
          <Divider size={formatSize(8)} />
          <Text style={styles.titleText}>{title}</Text>
          <IconV2 name={IconNameV2Enum.ChevronRight} size={16} />
        </View>
        <EarnCardSeparator />
        <View style={styles.footer}>
          {description !== undefined ? (
            <Text style={styles.description}>{description}</Text>
          ) : (
            <View style={styles.leftStatsItem}>
              <Text style={styles.statsItemLabel}>Current deposit amount:</Text>
              <Divider size={formatSize(2)} />
              <OptionalFormattedAmount
                amount={depositInFiat?.isFinite() ? depositInFiat : undefined}
                style={styles.statsItemValue}
                isDollarValue
                hideApproximateSign
                showAllDecimalPlaces
              />
            </View>
          )}
          <View style={styles.rightStatsItem}>
            <Text style={styles.statsItemLabel}>{rateLabel}:</Text>
            <Divider size={formatSize(2)} />
            <Text style={styles.statsItemValue}>{formattedRate}</Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  }
);
