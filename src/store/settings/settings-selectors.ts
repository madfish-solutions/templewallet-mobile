import { useCallback, useMemo } from 'react';

import { getExchangeRateSlug } from 'src/token/data/tokens-metadata';
import { FIAT_CURRENCIES } from 'src/utils/exchange-rate.util';
import { getFiatExchangeRate } from 'src/utils/get-fiat-exchange-rate';

import { useSelector } from '../selector';

import { getFiatToUsdRate } from './utils';

export const useThemeSelector = () => useSelector(({ settings }) => settings.theme);

export const useBiometricsEnabledSelector = () => useSelector(({ settings }) => settings.isBiometricsEnabled);

export const useAnalyticsEnabledSelector = () => useSelector(({ settings }) => settings.isAnalyticsEnabled);

export const useBalanceHiddenSelector = () => useSelector(({ settings }) => settings.isBalanceHiddenSetting);

/** @deprecated */
export const useRpcListSelector = () => useSelector(({ settings }) => settings.rpcList);
/** @deprecated */
export const useSelectedRpcUrlSelector = () => useSelector(({ settings }) => settings.selectedRpcUrl);

export const useCustomEvmRpcsSelector = () => useSelector(({ settings }) => settings.customEvmRpcs);
export const useCustomEvmBlockExplorersSelector = () => useSelector(({ settings }) => settings.customEvmBlockExplorers);
export const useEvmChainsSpecsSelector = () => useSelector(({ settings }) => settings.evmChainsSpecs);

export const useFiatCurrencySelector = () => useSelector(({ settings }) => settings.fiatCurrency);

export const useFiatToUsdRateSelector = () => useSelector(state => getFiatToUsdRate(state));

export const useCurrentFiatCurrencyMetadataSelector = () => {
  const fiatCurrency = useFiatCurrencySelector();
  const currentSymbol = useMemo(() => FIAT_CURRENCIES.find(x => x.name === fiatCurrency)?.symbol, [fiatCurrency]);

  return { name: fiatCurrency, symbol: currentSymbol };
};

export const useFirstAppLaunchSelector = () => useSelector(({ settings }) => settings.isFirstAppLaunch);

export const useUserIdSelector = () => useSelector(({ settings }) => settings.userId);

export const useSlippageSelector = () => useSelector(({ settings }) => settings.slippage);

export const useHideZeroBalancesSelector = () => useSelector(({ settings }) => settings.hideZeroBalances);

export const useIsShowLoaderSelector = () => useSelector(({ settings }) => settings.isShowLoader);

export const useIsApkBuildLaunchEventFiredSelector = () =>
  useSelector(({ settings }) => settings.isApkBuildLaunchEventFired);

export const useIsPushNotificationsEnabledEventFiredSelector = () =>
  useSelector(({ settings }) => settings.isPushNotificationsEnabledEventFired);

export const useIsBackupMadeSelector = () => {
  const isManualBackupMade = useSelector(({ settings }) => settings.isManualBackupMade);
  const isCloudBackupMade = useSelector(({ settings }) => settings.isCloudBackupMade);

  return useMemo(() => ({ isManualBackupMade, isCloudBackupMade }), [isManualBackupMade, isCloudBackupMade]);
};

export const useIsAnyBackupMadeSelector = () =>
  useSelector(({ settings }) => settings.isManualBackupMade || settings.isCloudBackupMade);

export const useOnRampOverlayStateSelector = () => useSelector(({ settings }) => settings.onRampOverlayState);

export const useApplicationOpenCounterSelector = () =>
  useSelector(({ settings }) => settings.applicationOpenCounter ?? 0);

export const useQualifyingSuccessCountSelector = () =>
  useSelector(({ settings }) => settings.qualifyingSuccessCount ?? 0);

export const usePendingReviewOperationSelector = () =>
  useSelector(({ settings }) => settings.pendingReviewOperation ?? null);

export const useLastReviewRequestedAtSelector = () =>
  useSelector(({ settings }) => settings.lastReviewRequestedAt ?? null);

export const useIsInAppUpdateAvailableSelector = () => useSelector(({ settings }) => settings.isInAppUpdateAvailable);

export const useIsInAppBrowserEnabledSelector = () => useSelector(({ settings }) => settings.isInAppBrowserEnabled);

export const useIsShowCollectibleInfoSelector = () => useSelector(({ settings }) => settings.isShowCollectibleInfo);

export const useIsKoloCardAnimationShownSelector = () =>
  useSelector(({ settings }) => settings.isKoloCardAnimationShown);

export const useIsCardReadyIntroShownSelector = () => useSelector(({ settings }) => settings.isCardReadyIntroShown);

export const useKoloForceLogoutOnNextOpenSelector = () =>
  useSelector(({ settings }) => settings.koloForceLogoutOnNextOpen);

export const useAssetExchangeRate = (slug: string) => {
  const rateSlug = getExchangeRateSlug(slug);
  const assetUsdExchangeRate = useSelector(state => state.currency.usdToTokenRates.data[rateSlug]);
  const fiatToUsdRate = useFiatToUsdRateSelector();

  return getFiatExchangeRate(assetUsdExchangeRate, fiatToUsdRate);
};

export const useAssetExchangeRateGetter = () => {
  const tokenUsdExchangeRates = useSelector(state => state.currency.usdToTokenRates.data);
  const fiatToUsdRate = useFiatToUsdRateSelector();

  return useCallback(
    (slug: string) => {
      const rateSlug = getExchangeRateSlug(slug);

      return getFiatExchangeRate(tokenUsdExchangeRates[rateSlug], fiatToUsdRate);
    },
    [tokenUsdExchangeRates, fiatToUsdRate]
  );
};
