import {
  activate,
  fetch as fetchConfigValues,
  fetchAndActivate,
  getRemoteConfig,
  getValue,
  onConfigUpdate,
  reset,
  setConfigSettings,
  setDefaults
} from '@react-native-firebase/remote-config';

import { ONE_MINUTE } from 'src/config/fixed-times';
import { emptyFn } from 'src/config/general';
import { getFirebaseApp } from 'src/utils/firebase-app.util';

import { DEFAULT_IN_APP_REVIEW_CONFIG, IN_APP_REVIEW_CONFIG_KEY, parseInAppReviewConfig } from './in-app-review-config';
import { setInAppReviewConfig, setInAppReviewConfigFetchError } from './in-app-review-config-store';

const MINIMUM_FETCH_INTERVAL_MILLIS = __DEV__ ? 0 : 12 * 60 * ONE_MINUTE;

type RemoteConfig = ReturnType<typeof getRemoteConfig>;

let loadPromise: Promise<void> | null = null;

const applyActivatedConfig = (remoteConfig: RemoteConfig) =>
  setInAppReviewConfig(parseInAppReviewConfig(getValue(remoteConfig, IN_APP_REVIEW_CONFIG_KEY).asString()), true);

// Within the minimum fetch interval `fetchAndActivate` succeeds with the cached config, even if it is outdated.
// Real-time updates ignore that interval, and a config published while the app was closed is delivered on connection.
const subscribeToConfigUpdates = (remoteConfig: RemoteConfig) =>
  onConfigUpdate(remoteConfig, {
    next: async () => {
      try {
        await activate(remoteConfig);
        setInAppReviewConfigFetchError(null);
        applyActivatedConfig(remoteConfig);
      } catch (error) {
        setInAppReviewConfigFetchError(error);
      }
    },
    error: setInAppReviewConfigFetchError,
    complete: emptyFn
  });

const configure = async (remoteConfig: RemoteConfig) => {
  await setConfigSettings(remoteConfig, { minimumFetchIntervalMillis: MINIMUM_FETCH_INTERVAL_MILLIS });
  await setDefaults(remoteConfig, {
    [IN_APP_REVIEW_CONFIG_KEY]: JSON.stringify(DEFAULT_IN_APP_REVIEW_CONFIG)
  });
};

const fetchRemoteConfig = async () => {
  try {
    await getFirebaseApp();
    const remoteConfig = getRemoteConfig();

    await configure(remoteConfig);

    try {
      await fetchAndActivate(remoteConfig);
      setInAppReviewConfigFetchError(null);
    } catch (error) {
      setInAppReviewConfigFetchError(error);
    }

    applyActivatedConfig(remoteConfig);
    subscribeToConfigUpdates(remoteConfig);
  } catch (error) {
    setInAppReviewConfig(DEFAULT_IN_APP_REVIEW_CONFIG, true);
    setInAppReviewConfigFetchError(error);
  }
};

export const loadInAppReviewConfig = () => {
  if (!loadPromise) {
    loadPromise = fetchRemoteConfig();
  }

  return loadPromise;
};

/** For debugging. Skips the minimum fetch interval; on Android, also drops the SDK's cached config and its ETag. */
export const forceRefetchInAppReviewConfig = async () => {
  await loadInAppReviewConfig();

  try {
    const remoteConfig = getRemoteConfig();

    try {
      await reset(remoteConfig);
      await configure(remoteConfig);
      await fetchConfigValues(remoteConfig, 0);
      await activate(remoteConfig);
      setInAppReviewConfigFetchError(null);
    } catch (error) {
      setInAppReviewConfigFetchError(error);
    }

    applyActivatedConfig(remoteConfig);
  } catch (error) {
    setInAppReviewConfigFetchError(error);
  }
};
