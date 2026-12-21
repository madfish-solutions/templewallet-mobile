import { BigNumber } from 'bignumber.js';
import { useCallback } from 'react';

import { IconV2 } from 'src/components/icon-v2';
import { IconNameV2Enum } from 'src/components/icon-v2/icon-name.enum';
import { delegationApy } from 'src/config/general';
import { LIMIT_FIN_FEATURES } from 'src/config/system';
import { AccountTypeEnum } from 'src/enums/account-type.enum';
import { OnRampOverlayState } from 'src/enums/on-ramp-overlay-state.enum';
import { useOnRampContinueOverlay } from 'src/hooks/use-on-ramp-continue-overlay.hook';
import { useBakeryRewardsStats } from 'src/hooks/use-tkey-rewards-stats.hook';
import { buildDelegationConfirmationParams } from 'src/modals/confirmation-modal/build-delegation-confirmation-params';
import { ModalsEnum } from 'src/navigator/enums/modals.enum';
import { ScreensEnum } from 'src/navigator/enums/screens.enum';
import { useNavigateToModal, useNavigateToScreen } from 'src/navigator/hooks/use-navigation.hook';
import { OnRampOverlay } from 'src/screens/wallet/on-ramp-overlay/on-ramp-overlay';
import { dispatch } from 'src/store';
import {
  useIsDelegationPendingSelector,
  useIsSelectedBakerKnownSelector,
  useSelectedBakerSelector
} from 'src/store/baking/baking-selectors';
import { setOnRampOverlayStateAction } from 'src/store/settings/settings-actions';
import { useAccount, useCurrentAccountTezosBalance } from 'src/store/wallet/wallet-selectors';
import { useColors } from 'src/styles/use-colors';
import { showWatchOnlyAccountToast } from 'src/toast/error-toast.utils';
import { TEMPLE_BAKER_ADDRESS } from 'src/utils/known-bakers';

import { RewardsCard, RewardsCardIntro, RewardsCardLoader, RewardsCardStats } from '../rewards-card';
import { RewardsPageSelectors } from '../selectors';

interface TempleBakeryCardProps {
  tezosAddress: string;
}

export const TempleBakeryCard = ({ tezosAddress }: TempleBakeryCardProps) => {
  const colors = useColors();
  const navigateToModal = useNavigateToModal();
  const navigateToScreen = useNavigateToScreen();
  const tezosBalance = useCurrentAccountTezosBalance();
  const isWatchOnly = useAccount()?.type === AccountTypeEnum.WATCH_ONLY_DEBUG;
  const isDelegatedToTempleBakery = useSelectedBakerSelector()?.address === TEMPLE_BAKER_ADDRESS;
  const isSelectedBakerKnown = useIsSelectedBakerKnownSelector(tezosAddress);
  const isDelegationPending = useIsDelegationPendingSelector(tezosAddress);
  const isDelegationStateSettled = isSelectedBakerKnown && !isDelegationPending;
  const { isOpened: onRampOverlayIsOpened, onClose: onOnRampOverlayClose } = useOnRampContinueOverlay();

  const delegateToTempleBakery = useCallback(() => {
    if (isWatchOnly) {
      showWatchOnlyAccountToast();
    } else if (new BigNumber(tezosBalance).isZero() && !LIMIT_FIN_FEATURES) {
      dispatch(setOnRampOverlayStateAction(OnRampOverlayState.Continue));
    } else {
      navigateToModal(ModalsEnum.Confirmation, buildDelegationConfirmationParams(tezosAddress, TEMPLE_BAKER_ADDRESS));
    }
  }, [isWatchOnly, navigateToModal, tezosAddress, tezosBalance]);

  const openDelegation = useCallback(() => navigateToScreen({ screen: ScreensEnum.Delegation }), [navigateToScreen]);

  const handlePress = isDelegatedToTempleBakery ? openDelegation : delegateToTempleBakery;

  const renderBody = () => {
    if (!isDelegationStateSettled) {
      return <RewardsCardLoader />;
    }

    if (isDelegatedToTempleBakery) {
      return <TempleBakeryStats tezosAddress={tezosAddress} />;
    }

    return (
      <RewardsCardIntro
        description="Tezos delegation with auto-payouts in TKEY run by the Temple Wallet team."
        footerText={`${delegationApy}% APY on your TEZ`}
        footerColor={colors.blue}
        footerBackgroundColor={colors.blue10}
      />
    );
  };

  return (
    <>
      <RewardsCard
        title="Temple Bakery"
        icon={<IconV2 name={IconNameV2Enum.Bank} color={colors.blue} />}
        accessory={<IconV2 name={IconNameV2Enum.ChevronRight} color={colors.blue} />}
        borderStartColor={colors.blue}
        borderEndColor={colors.blue}
        onPress={isDelegationStateSettled ? handlePress : undefined}
        testID={RewardsPageSelectors.TempleBakeryCard}
        testIDProperties={{ isDelegated: isDelegatedToTempleBakery }}
      >
        {renderBody()}
      </RewardsCard>
      <OnRampOverlay isStart={false} onClose={onOnRampOverlayClose} isOpen={onRampOverlayIsOpened} />
    </>
  );
};

const TempleBakeryStats = ({ tezosAddress }: TempleBakeryCardProps) => {
  const { isLoading, stats } = useBakeryRewardsStats(tezosAddress);

  return <RewardsCardStats isLoading={isLoading} stats={stats} />;
};
