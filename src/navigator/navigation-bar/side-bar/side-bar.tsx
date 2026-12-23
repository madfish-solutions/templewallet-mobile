import React, { memo, useCallback } from 'react';
import { ScrollView, View } from 'react-native';

import { Divider } from 'src/components/divider/divider';
import { InsetSubstitute } from 'src/components/inset-substitute/inset-substitute';
import { InternetConnectionStatus } from 'src/components/internet-connection-status';
import { OctopusWithLove } from 'src/components/octopus-with-love/octopus-with-love';
import { LIMIT_DAPPS_FEATURES, LIMIT_FIN_FEATURES, LIMIT_NFT_FEATURES } from 'src/config/system';
import { ScreensOrModalsEnum } from 'src/interfaces/stacks.interface';
import {
  dAppsStackScreens,
  nftStackScreens,
  rewardsStackScreens,
  ScreensEnum,
  settingsStackScreens,
  swapStackScreens,
  walletStackScreens
} from 'src/navigator/enums/screens.enum';
import { formatSize } from 'src/styles/format-size';
import { isStackFocused } from 'src/utils/is-stack-focused.util';

import { NavigationBarIconNameEnum } from '../navigation-bar-icon/icon-name.enum';
import { useIsManageCollectiblesTab, useSwapScreenParams } from '../utils';

import { SideBarButton } from './side-bar-button/side-bar-button';
import { useSideBarStyles } from './side-bar.styles';

interface Props {
  currentRouteName: ScreensOrModalsEnum;
}

export const SideBar = memo<Props>(({ currentRouteName }) => {
  const styles = useSideBarStyles();
  const swapScreenParams = useSwapScreenParams(currentRouteName);
  const isManageCollectiblesTab = useIsManageCollectiblesTab(currentRouteName);

  const isStackFocusedMemo = useCallback(
    (screensStack: ScreensOrModalsEnum[]) => isStackFocused(currentRouteName, screensStack),
    [currentRouteName]
  );

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollViewContentContainer}>
        <View>
          <InsetSubstitute />
          <Divider size={formatSize(8)} />
          <SideBarButton
            label="Wallet"
            iconName={NavigationBarIconNameEnum.Wallet}
            routeName={ScreensEnum.Wallet}
            focused={
              (isStackFocusedMemo(walletStackScreens) && !isManageCollectiblesTab) ||
              isStackFocusedMemo(settingsStackScreens)
            }
          />
          <SideBarButton
            label={LIMIT_NFT_FEATURES ? 'Collectibles' : 'NFT'}
            iconName={NavigationBarIconNameEnum.Nft}
            routeName={ScreensEnum.CollectiblesHome}
            focused={isStackFocusedMemo(nftStackScreens) || isManageCollectiblesTab}
          />
          {!LIMIT_FIN_FEATURES && (
            <SideBarButton
              label="Swap"
              iconName={NavigationBarIconNameEnum.Swap}
              routeName={ScreensEnum.SwapScreen}
              swapScreenParams={swapScreenParams}
              focused={isStackFocusedMemo(swapStackScreens)}
            />
          )}
          <SideBarButton
            label={LIMIT_DAPPS_FEATURES ? 'Explore' : 'DApps'}
            iconName={NavigationBarIconNameEnum.DApps}
            routeName={ScreensEnum.DApps}
            focused={isStackFocusedMemo(dAppsStackScreens)}
          />
          <SideBarButton
            label="Rewards"
            iconName={NavigationBarIconNameEnum.Rewards}
            routeName={ScreensEnum.Rewards}
            focused={isStackFocusedMemo(rewardsStackScreens)}
          />
        </View>

        <View>
          <OctopusWithLove />
          <Divider size={formatSize(8)} />
          <InternetConnectionStatus sideBar />
          <InsetSubstitute type="bottom" />
        </View>
      </ScrollView>
    </View>
  );
});
