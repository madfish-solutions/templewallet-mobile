import { useCallback } from 'react';
import { Alert } from 'react-native';

import { IconV2 } from 'src/components/icon-v2';
import { IconNameV2Enum } from 'src/components/icon-v2/icon-name.enum';
import { TouchableIconV2 } from 'src/components/touchable-icon-v2';
import { useTkeyRewardsStats } from 'src/hooks/use-tkey-rewards-stats.hook';
import { ModalsEnum } from 'src/navigator/enums/modals.enum';
import { useNavigateToModal } from 'src/navigator/hooks/use-navigation.hook';
import { useIsPartnersPromoEnabledSelector } from 'src/store/partners-promotion/partners-promotion-selectors';
import { formatSize } from 'src/styles/format-size';
import { useColors } from 'src/styles/use-colors';

import { RewardsCard, RewardsCardIntro, RewardsCardStats } from '../rewards-card';
import { RewardsPageSelectors } from '../selectors';

const TITLE = 'Promo rewards';
const BORDER_YELLOW = '#FFD600';

export const PromoRewardsCard = () => {
  const colors = useColors();
  const isPromoEnabled = useIsPartnersPromoEnabledSelector();
  const navigateToModal = useNavigateToModal();
  const { isLoading, stats } = useTkeyRewardsStats();

  const openEnableModal = useCallback(() => navigateToModal(ModalsEnum.PromoRewardsEnable), [navigateToModal]);

  if (!isPromoEnabled) {
    return (
      <RewardsCard
        title={TITLE}
        icon={<IconV2 name={IconNameV2Enum.Reward} />}
        accessory={<IconV2 name={IconNameV2Enum.ChevronRight} />}
        borderStartColor={BORDER_YELLOW}
        borderEndColor={colors.orange}
        onPress={openEnableModal}
        testID={RewardsPageSelectors.PromoRewardsCard}
      >
        <RewardsCardIntro
          description="Earn TKEY token through built-in promo feature and claim your slice of 20% monthly rewards."
          footerText="Up to 511 TKEY / month"
          footerColor={colors.orange}
          footerBackgroundColor={colors.peach10}
        />
      </RewardsCard>
    );
  }

  return (
    <RewardsCard
      title={TITLE}
      icon={<IconV2 name={IconNameV2Enum.Reward} />}
      accessory={
        <TouchableIconV2
          name={IconNameV2Enum.InfoFill}
          size={formatSize(16)}
          iconSize={16}
          color={colors.gray2}
          onPress={showPayoutInfo}
          testID={RewardsPageSelectors.PromoRewardsInfoButton}
        />
      }
      borderStartColor={colors.orange}
      borderEndColor={BORDER_YELLOW}
    >
      <RewardsCardStats isLoading={isLoading} stats={stats} />
    </RewardsCard>
  );
};

const showPayoutInfo = () =>
  Alert.alert(TITLE, 'This section displays your rewards for Promo. You can manage this feature in the Settings.');
