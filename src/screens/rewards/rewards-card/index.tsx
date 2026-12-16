import { PropsWithChildren, ReactNode } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { Defs, LinearGradient, Rect, Stop, Svg } from 'react-native-svg';

import { TouchableWithAnalytics } from 'src/components/touchable-with-analytics';
import { useLayoutSizes } from 'src/hooks/use-layout-sizes.hook';
import type { TkeyRewardsAmounts } from 'src/hooks/use-tkey-rewards-stats.hook';
import { TestIdProps } from 'src/interfaces/test-id.props';
import { formatSize } from 'src/styles/format-size';
import { formatAssetAmount, ZERO } from 'src/utils/number.util';

import { BORDER_RADIUS, useRewardsCardStyles } from './styles';

interface RewardsCardProps extends PropsWithChildren, TestIdProps {
  title: string;
  icon: ReactNode;
  accessory: ReactNode;
  borderStartColor: string;
  borderEndColor: string;
  onPress?: EmptyFn;
}

export const RewardsCard = ({
  title,
  icon,
  accessory,
  borderStartColor,
  borderEndColor,
  onPress,
  testID,
  testIDProperties,
  children
}: RewardsCardProps) => {
  const styles = useRewardsCardStyles();
  const { layoutWidth, layoutHeight, handleLayout } = useLayoutSizes();

  const content = (
    <View style={styles.clippedArea} onLayout={handleLayout}>
      <View style={styles.header}>
        {icon}
        <Text style={styles.title}>{title}</Text>
        {accessory}
      </View>
      {children}
      {layoutWidth > 0 && (
        <Svg pointerEvents="none" style={styles.border} width={layoutWidth} height={layoutHeight}>
          <Defs>
            <LinearGradient id="rewardsCardBorder" x1="0%" y1="0%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor={borderStartColor} />
              <Stop offset="100%" stopColor={borderEndColor} />
            </LinearGradient>
          </Defs>
          <Rect
            width={layoutWidth}
            height={layoutHeight}
            rx={BORDER_RADIUS}
            ry={BORDER_RADIUS}
            fill="none"
            stroke="url(#rewardsCardBorder)"
            strokeWidth={formatSize(2)}
          />
        </Svg>
      )}
    </View>
  );

  return onPress ? (
    <TouchableWithAnalytics style={styles.root} onPress={onPress} testID={testID} testIDProperties={testIDProperties}>
      {content}
    </TouchableWithAnalytics>
  ) : (
    <View style={styles.root}>{content}</View>
  );
};

interface RewardsCardIntroProps {
  description: string;
  footerText: string;
  footerColor: string;
  footerBackgroundColor: string;
}

export const RewardsCardIntro = ({
  description,
  footerText,
  footerColor,
  footerBackgroundColor
}: RewardsCardIntroProps) => {
  const styles = useRewardsCardStyles();

  return (
    <>
      <Text style={styles.description}>{description}</Text>
      <View style={[styles.introFooter, { backgroundColor: footerBackgroundColor }]}>
        <Text style={[styles.introFooterText, { color: footerColor }]}>{footerText}</Text>
      </View>
    </>
  );
};

interface RewardsCardStatsProps {
  isLoading: boolean;
  stats: TkeyRewardsAmounts | undefined;
}

export const RewardsCardLoader = () => {
  const styles = useRewardsCardStyles();

  return (
    <View style={styles.body}>
      <ActivityIndicator size="small" style={styles.loader} />
    </View>
  );
};

export const RewardsCardStats = ({ isLoading, stats }: RewardsCardStatsProps) => {
  const styles = useRewardsCardStyles();

  if (isLoading) {
    return <RewardsCardLoader />;
  }

  const lastAmount = stats?.lastAmount ?? ZERO;
  const isLastAmountPositive = lastAmount.gt(ZERO);

  return (
    <View style={styles.body}>
      <View style={styles.stat}>
        <Text style={styles.label}>All time:</Text>
        <Text style={styles.value}>{formatAssetAmount(stats?.total ?? ZERO, 2, true)} TKEY</Text>
      </View>
      <View style={[styles.stat, styles.statEnd]}>
        <Text style={styles.label}>Last payment:</Text>
        <Text style={[styles.value, isLastAmountPositive && styles.positiveValue]}>
          {(isLastAmountPositive ? '+' : '') + formatAssetAmount(lastAmount, 2, true)} TKEY
        </Text>
      </View>
    </View>
  );
};
