import { createReducer } from '@reduxjs/toolkit';

import { OnRampOverlayState } from 'src/enums/on-ramp-overlay-state.enum';

import { OLD_OTHER_RPC_URLS, TEMPLE_RPC } from '../../utils/rpc/rpc-list.ts';
import { resetApplicationAction, resetKeychainOnInstallAction } from '../root-state.actions';

import {
  addCustomRpc,
  editCustomRpc,
  removeCustomRpc,
  walletOpenedAction,
  changeTheme,
  requestSeedPhraseBackupAction,
  setFiatCurrency,
  setIsAnalyticsEnabled,
  setIsBalanceHidden,
  setIsBiometricsEnabled,
  setIsDomainAddressShown,
  setIsShowLoaderAction,
  setSelectedRpcUrl,
  setSlippage,
  setHideZeroBalances,
  toggleDomainAddressShown,
  madeManualBackupAction,
  madeCloudBackupAction,
  setOnRampOverlayStateAction,
  setIsApkBuildLaunchEventFired,
  setIsPushNotificationsEnabledEventFired,
  switchIsShowCollectibleInfoAction,
  setIsInAppUpdateAvailableAction,
  setIsInAppBrowserEnabledAction,
  resetPermanentInitialSettingsAction,
  setKoloCardAnimationShownAction,
  setCardReadyIntroShownAction,
  setKoloForceLogoutOnNextOpenAction,
  ensureOldRpcUrlsRemovedAction,
  recordQualifyingSuccessAction,
  clearPendingReviewAction,
  setLastReviewRequestedAtAction
} from './settings-actions';
import { SettingsState, settingsInitialState } from './settings-state';
import { alterCustomRPC } from './utils';

export const settingsReducers = createReducer<SettingsState>(settingsInitialState, builder => {
  builder.addCase(changeTheme, (state, { payload: theme }) => ({ ...state, theme }));

  builder.addCase(setIsShowLoaderAction, (state, { payload: isShowLoader }) => ({ ...state, isShowLoader }));

  builder.addCase(resetApplicationAction.fail, state => ({ ...state, isShowLoader: false }));

  builder.addCase(resetPermanentInitialSettingsAction, state => {
    state.isShowLoader = false;
    state.onRampOverlayState = OnRampOverlayState.Closed;
  });

  builder.addCase(setIsBiometricsEnabled, (state, { payload: isBiometricsEnabled }) => ({
    ...state,
    isBiometricsEnabled
  }));

  builder.addCase(setHideZeroBalances, (state, { payload: hideZeroBalances }) => ({
    ...state,
    hideZeroBalances
  }));

  builder.addCase(setIsAnalyticsEnabled, (state, { payload: isAnalyticsEnabled }) => ({
    ...state,
    isAnalyticsEnabled
  }));

  builder.addCase(setIsBalanceHidden, (state, { payload: isBalanceHiddenSetting }) => ({
    ...state,
    isBalanceHiddenSetting
  }));

  builder.addCase(addCustomRpc, (state, { payload: customRpc }) => ({
    ...state,
    rpcList: [...state.rpcList, customRpc]
  }));
  builder.addCase(editCustomRpc, (state, { payload: { url, values } }) => void alterCustomRPC(state, url, values));
  builder.addCase(removeCustomRpc, (state, { payload: url }) => void alterCustomRPC(state, url));
  builder.addCase(setSelectedRpcUrl, (state, { payload: selectedRpcUrl }) => ({
    ...state,
    selectedRpcUrl
  }));
  builder.addCase(setFiatCurrency, (state, { payload: fiatCurrency }) => ({
    ...state,
    fiatCurrency
  }));
  builder.addCase(resetKeychainOnInstallAction.success, state => ({
    ...state,
    isFirstAppLaunch: false
  }));
  builder.addCase(setSlippage, (state, { payload: slippage }) => ({
    ...state,
    slippage
  }));

  builder.addCase(toggleDomainAddressShown, state => ({
    ...state,
    isShownDomainName: !state.isShownDomainName
  }));
  builder.addCase(setIsDomainAddressShown, (state, { payload: isShownDomainName }) => ({
    ...state,
    isShownDomainName
  }));

  builder.addCase(setIsApkBuildLaunchEventFired, (state, { payload: isApkBuildLaunchEventFired }) => ({
    ...state,
    isApkBuildLaunchEventFired
  }));

  builder.addCase(
    setIsPushNotificationsEnabledEventFired,
    (state, { payload: isPushNotificationsEnabledEventFired }) => ({
      ...state,
      isPushNotificationsEnabledEventFired
    })
  );

  builder.addCase(requestSeedPhraseBackupAction, state => ({
    ...state,
    isManualBackupMade: false,
    isCloudBackupMade: false
  }));

  builder.addCase(madeManualBackupAction, state => ({
    ...state,
    isManualBackupMade: true
  }));

  builder.addCase(madeCloudBackupAction, state => ({
    ...state,
    isCloudBackupMade: true
  }));

  builder.addCase(switchIsShowCollectibleInfoAction, state => ({
    ...state,
    isShowCollectibleInfo: !state.isShowCollectibleInfo
  }));

  builder.addCase(setOnRampOverlayStateAction, (state, { payload: onRampOverlayState }) => {
    state.onRampOverlayState = onRampOverlayState;
  });

  builder.addCase(walletOpenedAction, state => ({
    ...state,
    applicationOpenCounter: (state.applicationOpenCounter ?? 0) + 1
  }));

  builder.addCase(setIsInAppUpdateAvailableAction, (state, { payload }) => ({
    ...state,
    isInAppUpdateAvailable: payload
  }));

  builder.addCase(setIsInAppBrowserEnabledAction, (state, { payload }) => ({
    ...state,
    isInAppBrowserEnabled: payload
  }));

  builder.addCase(setKoloCardAnimationShownAction, state => ({
    ...state,
    isKoloCardAnimationShown: true
  }));

  builder.addCase(setCardReadyIntroShownAction, state => ({
    ...state,
    isCardReadyIntroShown: true
  }));

  builder.addCase(setKoloForceLogoutOnNextOpenAction, (state, { payload }) => ({
    ...state,
    koloForceLogoutOnNextOpen: payload
  }));

  builder.addCase(recordQualifyingSuccessAction, (state, { payload }) => ({
    ...state,
    qualifyingSuccessCount: (state.qualifyingSuccessCount ?? 0) + 1,
    pendingReviewOperation: payload.armPrompt ? payload.operation : null
  }));

  builder.addCase(clearPendingReviewAction, state => ({
    ...state,
    pendingReviewOperation: null
  }));

  builder.addCase(setLastReviewRequestedAtAction, (state, { payload }) => ({
    ...state,
    lastReviewRequestedAt: payload,
    pendingReviewOperation: null
  }));

  builder.addCase(ensureOldRpcUrlsRemovedAction, state => {
    state.rpcList = state.rpcList.filter(rpc => !OLD_OTHER_RPC_URLS.includes(rpc.url));
    if (OLD_OTHER_RPC_URLS.includes(state.selectedRpcUrl)) {
      state.selectedRpcUrl = TEMPLE_RPC.url;
    }
  });
});
