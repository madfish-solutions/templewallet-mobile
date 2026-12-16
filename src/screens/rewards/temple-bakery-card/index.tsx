import { OpKind } from '@taquito/rpc';
import { BigNumber } from 'bignumber.js';
import { useCallback } from 'react';

import { IconV2 } from 'src/components/icon-v2';
import { IconNameV2Enum } from 'src/components/icon-v2/icon-name.enum';
import { delegationApy } from 'src/config/general';
import { LIMIT_FIN_FEATURES } from 'src/config/system';
import { OnRampOverlayState } from 'src/enums/on-ramp-overlay-state.enum';
import { useOnRampContinueOverlay } from 'src/hooks/use-on-ramp-continue-overlay.hook';
import { useBakeryRewardsStats } from 'src/hooks/use-tkey-rewards-stats.hook';
import { ConfirmationTypeEnum } from 'src/interfaces/confirm-payload/confirmation-type.enum';
import { ModalsEnum } from 'src/navigator/enums/modals.enum';
import { ScreensEnum } from 'src/navigator/enums/screens.enum';
import { useNavigateToModal, useNavigateToScreen } from 'src/navigator/hooks/use-navigation.hook';
import { OnRampOverlay } from 'src/screens/wallet/on-ramp-overlay/on-ramp-overlay';
import { dispatch } from 'src/store';
import { useSelectedBakerSelector } from 'src/store/baking/baking-selectors';
import { setOnRampOverlayStateAction } from 'src/store/settings/settings-actions';
import { useCurrentAccountTezosBalance } from 'src/store/wallet/wallet-selectors';
import { useColors } from 'src/styles/use-colors';
import { TEMPLE_BAKER_ADDRESS } from 'src/utils/known-bakers';

import { RewardsCard, RewardsCardIntro, RewardsCardStats } from '../rewards-card';
import { RewardsPageSelectors } from '../selectors';

interface TempleBakeryCardProps {
  tezosAddress: string;
}

export const TempleBakeryCard = ({ tezosAddress }: TempleBakeryCardProps) => {
  const colors = useColors();
  const navigateToModal = useNavigateToModal();
  const navigateToScreen = useNavigateToScreen();
  const tezosBalance = useCurrentAccountTezosBalance();
  const isDelegatedToTempleBakery = useSelectedBakerSelector()?.address === TEMPLE_BAKER_ADDRESS;
  const { isOpened: onRampOverlayIsOpened, onClose: onOnRampOverlayClose } = useOnRampContinueOverlay();

  const delegateToTempleBakery = useCallback(() => {
    if (new BigNumber(tezosBalance).isZero() && !LIMIT_FIN_FEATURES) {
      dispatch(setOnRampOverlayStateAction(OnRampOverlayState.Continue));
    } else {
      navigateToModal(ModalsEnum.Confirmation, {
        type: ConfirmationTypeEnum.InternalOperations,
        opParams: [{ kind: OpKind.DELEGATION, delegate: TEMPLE_BAKER_ADDRESS, source: tezosAddress }],
        testID: 'TEMPLE_BAKER_DELEGATION'
      });
    }
  }, [navigateToModal, tezosAddress, tezosBalance]);

  const openDelegation = useCallback(() => navigateToScreen({ screen: ScreensEnum.Delegation }), [navigateToScreen]);

  return (
    <>
      <RewardsCard
        title="Temple Bakery"
        icon={<IconV2 name={IconNameV2Enum.Bank} color={colors.blue} />}
        accessory={<IconV2 name={IconNameV2Enum.ChevronRight} color={colors.blue} />}
        borderStartColor={colors.blue}
        borderEndColor={colors.blue}
        onPress={isDelegatedToTempleBakery ? openDelegation : delegateToTempleBakery}
        testID={RewardsPageSelectors.TempleBakeryCard}
      >
        {isDelegatedToTempleBakery ? (
          <TempleBakeryStats tezosAddress={tezosAddress} />
        ) : (
          <RewardsCardIntro
            description="Tezos delegation with auto-payouts in TKEY run by the Temple Wallet team."
            footerText={`${delegationApy}% APY on your TEZ`}
            footerColor={colors.blue}
            footerBackgroundColor={colors.blue10}
          />
        )}
      </RewardsCard>
      <OnRampOverlay isStart={false} onClose={onOnRampOverlayClose} isOpen={onRampOverlayIsOpened} />
    </>
  );
};

const TempleBakeryStats = ({ tezosAddress }: TempleBakeryCardProps) => {
  const { isLoading, stats } = useBakeryRewardsStats(tezosAddress);

  return <RewardsCardStats isLoading={isLoading} stats={stats} />;
};
