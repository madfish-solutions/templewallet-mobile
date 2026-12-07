import type { default as BigNumber } from 'bignumber.js';
import React, { memo } from 'react';
import { Text, View } from 'react-native';

import { OptionalFormattedAmount } from 'src/components/optional-formatted-amount';
import { useCurrentFiatCurrencyMetadataSelector } from 'src/store/settings/settings-selectors';

import { AssetAmounts } from '../use-amounts';

import { useStatsItemStyles } from './styles';

interface Props {
  title: string;
  amounts: AssetAmounts;
  wasLoading: boolean;
  fiatEquivalentIsMain: boolean;
  tokenSymbol: string;
  showInUsd?: boolean;
  usdValue?: BigNumber;
}

export const StatsItem = memo<Props>(
  ({ title, amounts, wasLoading, fiatEquivalentIsMain, tokenSymbol, showInUsd, usdValue }) => {
    const { symbol: fiatSymbol } = useCurrentFiatCurrencyMetadataSelector();
    const styles = useStatsItemStyles();

    const mainAmount = fiatEquivalentIsMain ? amounts.fiatEquivalent : amounts.amount;

    return (
      <View style={styles.root}>
        <Text style={styles.title}>{title}</Text>
        <OptionalFormattedAmount
          isDollarValue={fiatEquivalentIsMain}
          symbol={fiatEquivalentIsMain ? undefined : tokenSymbol}
          fiatSymbol={showInUsd ? 'USD' : undefined}
          amount={showInUsd ? usdValue : wasLoading ? mainAmount : undefined}
          style={styles.value}
        />
        {!fiatEquivalentIsMain && (
          <OptionalFormattedAmount
            style={styles.fiatEquity}
            isDollarValue
            showAllDecimalPlaces
            symbol={fiatSymbol}
            amount={amounts.fiatEquivalent}
          />
        )}
      </View>
    );
  }
);
