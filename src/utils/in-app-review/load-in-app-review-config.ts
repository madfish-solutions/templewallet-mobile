import {
  fetchAndActivate,
  getRemoteConfig,
  getValue,
  setConfigSettings,
  setDefaults
} from '@react-native-firebase/remote-config';

import { ONE_MINUTE } from 'src/config/fixed-times';
import { getFirebaseApp } from 'src/utils/firebase-app.util';

import { DEFAULT_IN_APP_REVIEW_CONFIG, IN_APP_REVIEW_CONFIG_KEY, parseInAppReviewConfig } from './in-app-review-config';
import { setInAppReviewConfig, setInAppReviewConfigFetchError } from './in-app-review-config-store';

const MINIMUM_FETCH_INTERVAL_MILLIS = __DEV__ ? 0 : 12 * 60 * ONE_MINUTE;

let loadPromise: Promise<void> | null = null;

const fetchRemoteConfig = async () => {
  try {
    await getFirebaseApp();
    const remoteConfig = getRemoteConfig();

    await setConfigSettings(remoteConfig, { minimumFetchIntervalMillis: MINIMUM_FETCH_INTERVAL_MILLIS });
    await setDefaults(remoteConfig, {
      [IN_APP_REVIEW_CONFIG_KEY]: JSON.stringify(DEFAULT_IN_APP_REVIEW_CONFIG)
    });

    try {
      await fetchAndActivate(remoteConfig);
      setInAppReviewConfigFetchError(null);
    } catch (error) {
      setInAppReviewConfigFetchError(error);
    }

    setInAppReviewConfig(parseInAppReviewConfig(getValue(remoteConfig, IN_APP_REVIEW_CONFIG_KEY).asString()), true);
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
