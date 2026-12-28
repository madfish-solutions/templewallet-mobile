import { nanoid } from '@reduxjs/toolkit';
import { Appearance } from 'react-native';

import { LIMIT_DAPPS_FEATURES } from 'src/config/system';
import { OnRampOverlayState } from 'src/enums/on-ramp-overlay-state.enum';
import { RpcInterface } from 'src/interfaces/rpc.interface';
import { ThemesEnum } from 'src/interfaces/theme.enum';
import { EvmRpc, BlockExplorer, EvmChainSpecs, DEFAULT_EVM_CHAINS_SPECS } from 'src/types/networks';
import { FiatCurrenciesEnum } from 'src/utils/exchange-rate.util';
import { QualifyingOperation } from 'src/utils/in-app-review/in-app-review.types';
import { RpcList } from 'src/utils/rpc/rpc-list';

export interface SettingsState {
  theme: ThemesEnum;
  isBiometricsEnabled: boolean;
  isAnalyticsEnabled: boolean;
  isBalanceHiddenSetting: boolean;
  /** @deprecated */
  rpcList: RpcInterface[];
  /** @deprecated */
  selectedRpcUrl: string;
  isFirstAppLaunch: boolean;
  userId: string;
  slippage: number;
  fiatCurrency: FiatCurrenciesEnum;
  isShownDomainName: boolean;
  hideZeroBalances: boolean;
  isShowLoader: boolean;
  isManualBackupMade: boolean;
  isCloudBackupMade: boolean;
  /** @deprecated */
  isOnRampPossibility?: boolean;
  onRampOverlayState: OnRampOverlayState;
  /** @deprecated */
  isOnRampHasBeenShownBefore?: boolean;
  applicationOpenCounter: number;
  qualifyingSuccessCount: number;
  pendingReviewOperation: QualifyingOperation | null;
  lastReviewRequestedAt: number | null;
  /** @deprecated */
  isEnableAdsBanner?: boolean;
  isApkBuildLaunchEventFired: boolean;
  isPushNotificationsEnabledEventFired: boolean;
  isShowCollectibleInfo: boolean;
  isInAppUpdateAvailable: boolean;
  isInAppBrowserEnabled: boolean;
  isKoloCardAnimationShown: boolean;
  isCardReadyIntroShown: boolean;
  koloForceLogoutOnNextOpen: boolean;
  customEvmRpcs: Record<number, EvmRpc[]>;
  customEvmBlockExplorers: Record<number, BlockExplorer[]>;
  evmChainsSpecs: EvmChainSpecs[];
}

export const settingsInitialState: SettingsState = {
  theme: Appearance.getColorScheme() === 'dark' ? ThemesEnum.dark : ThemesEnum.light,
  isBiometricsEnabled: false,
  isAnalyticsEnabled: true,
  isBalanceHiddenSetting: false,
  rpcList: RpcList,
  selectedRpcUrl: RpcList[0].url,
  isFirstAppLaunch: true,
  userId: nanoid(),
  slippage: 0.25,
  fiatCurrency: FiatCurrenciesEnum.USD,
  isShownDomainName: false,
  hideZeroBalances: false,
  isShowLoader: false,
  isManualBackupMade: true,
  isCloudBackupMade: true,
  applicationOpenCounter: 0,
  qualifyingSuccessCount: 0,
  pendingReviewOperation: null,
  lastReviewRequestedAt: null,
  onRampOverlayState: OnRampOverlayState.Closed,
  isApkBuildLaunchEventFired: false,
  isPushNotificationsEnabledEventFired: false,
  isShowCollectibleInfo: false,
  isInAppUpdateAvailable: false,
  isInAppBrowserEnabled: !LIMIT_DAPPS_FEATURES,
  isKoloCardAnimationShown: false,
  isCardReadyIntroShown: false,
  koloForceLogoutOnNextOpen: false,
  customEvmRpcs: {},
  customEvmBlockExplorers: {},
  evmChainsSpecs: DEFAULT_EVM_CHAINS_SPECS
};
