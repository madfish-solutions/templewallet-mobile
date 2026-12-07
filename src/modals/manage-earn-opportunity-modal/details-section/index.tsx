import React, { memo } from 'react';
import { Text, View } from 'react-native';

import { LiquidityBakingFarm } from 'src/apis/liquidity-baking/types';
import { Divider } from 'src/components/divider/divider';
import { Icon } from 'src/components/icon/icon';
import { IconNameEnum } from 'src/components/icon/icon-name.enum';
import { UserStakeValueInterface } from 'src/interfaces/user-stake-value.interface';
import { formatSize } from 'src/styles/format-size';

import { DetailsCard } from '../details-card';

import { useDetailsSectionStyles } from './styles';

interface Props {
  earnOpportunityItem: LiquidityBakingFarm;
  stake?: UserStakeValueInterface;
  loading: boolean;
}

export const DetailsSection = memo<Props>(({ earnOpportunityItem, stake, loading }) => {
  const styles = useDetailsSectionStyles();

  return (
    <>
      <View style={styles.detailsTitle}>
        <View style={styles.liquidityBakingIconWrapper}>
          <Icon name={IconNameEnum.LiquidityBakingLogo} size={formatSize(16)} />
        </View>
        <Divider size={formatSize(8)} />
        <Text style={styles.detailsTitleText}>Liquidity Baking Details</Text>
      </View>

      <Divider size={formatSize(16)} />
      <DetailsCard earnOpportunityItem={earnOpportunityItem} stake={stake} loading={loading} />
    </>
  );
});
