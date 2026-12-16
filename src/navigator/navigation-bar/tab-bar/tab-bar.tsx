import React, { memo, useCallback } from 'react';
import { View } from 'react-native';

import { InsetSubstitute } from 'src/components/inset-substitute/inset-substitute';
import { InternetConnectionStatus } from 'src/components/internet-connection-status';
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
import { isStackFocused } from 'src/utils/is-stack-focused.util';

import { NavigationBarIconNameEnum } from '../navigation-bar-icon/icon-name.enum';
import { useIsManageCollectiblesTab, useSwapScreenParams } from '../utils';

import { TabBarButton } from './tab-bar-button/tab-bar-button';
import { useTabBarStyles } from './tab-bar.styles';

interface Props {
  currentRouteName: ScreensOrModalsEnum;
}

export const TabBar = memo<Props>(({ currentRouteName }) => {
  const styles = useTabBarStyles();

  const swapScreenParams = useSwapScreenParams(currentRouteName);
  const isManageCollectiblesTab = useIsManageCollectiblesTab(currentRouteName);

  const isStackFocusedMemo = useCallback(
    (screensStack: ScreensOrModalsEnum[]) => isStackFocused(currentRouteName, screensStack),
    [currentRouteName]
  );

  return (
    <>
      <InternetConnectionStatus />
      <View style={styles.container}>
        <View style={styles.buttonsContainer}>
          <TabBarButton
            label="Wallet"
            iconName={NavigationBarIconNameEnum.Wallet}
            routeName={ScreensEnum.Wallet}
            focused={
              (isStackFocusedMemo(walletStackScreens) && !isManageCollectiblesTab) ||
              isStackFocusedMemo(settingsStackScreens)
            }
          />
          <TabBarButton
            label={LIMIT_NFT_FEATURES ? 'Collectibles' : 'NFT'}
            iconName={NavigationBarIconNameEnum.Nft}
            routeName={ScreensEnum.CollectiblesHome}
            focused={isStackFocusedMemo(nftStackScreens) || isManageCollectiblesTab}
          />
          {!LIMIT_FIN_FEATURES && (
            <TabBarButton
              label="Swap"
              iconName={NavigationBarIconNameEnum.Swap}
              routeName={ScreensEnum.SwapScreen}
              swapScreenParams={swapScreenParams}
              focused={isStackFocusedMemo(swapStackScreens)}
            />
          )}
          <TabBarButton
            label={LIMIT_DAPPS_FEATURES ? 'Explore' : 'DApps'}
            iconName={NavigationBarIconNameEnum.DApps}
            routeName={ScreensEnum.DApps}
            focused={isStackFocusedMemo(dAppsStackScreens)}
          />
          <TabBarButton
            label="Rewards"
            iconName={NavigationBarIconNameEnum.Rewards}
            routeName={ScreensEnum.Rewards}
            focused={isStackFocusedMemo(rewardsStackScreens)}
          />
        </View>
        <InsetSubstitute type="bottom" />
      </View>
    </>
  );
});
