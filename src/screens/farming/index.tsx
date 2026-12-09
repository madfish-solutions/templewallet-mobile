import React, { FC } from 'react';
import { ActivityIndicator, ScrollView } from 'react-native';

import { DataPlaceholder } from 'src/components/data-placeholder/data-placeholder';
import { Divider } from 'src/components/divider/divider';
import { useLiquidityBaking } from 'src/hooks/use-liquidity-baking';
import { ScreensEnum } from 'src/navigator/enums/screens.enum';
import { formatSize } from 'src/styles/format-size';
import { usePageAnalytic } from 'src/utils/analytics/use-analytics.hook';

import { FarmItem } from './farm-item';

export const Farming: FC = () => {
  const { farm, error, stake, depositInFiat } = useLiquidityBaking();

  usePageAnalytic(ScreensEnum.Farming);

  return (
    <ScrollView>
      <Divider size={formatSize(16)} />
      {farm ? (
        <FarmItem farm={farm} hasDeposit={stake !== undefined} depositInFiat={depositInFiat} />
      ) : error ? (
        <DataPlaceholder text="Could not load Liquidity Baking." />
      ) : (
        <ActivityIndicator size="large" />
      )}
      <Divider size={formatSize(16)} />
    </ScrollView>
  );
};
