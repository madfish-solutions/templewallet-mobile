import { useEffect, useSyncExternalStore } from 'react';

import {
  getInAppReviewConfig,
  isInAppReviewConfigReady,
  subscribeInAppReviewConfig
} from 'src/utils/in-app-review/in-app-review-config-store';
import { loadInAppReviewConfig } from 'src/utils/in-app-review/load-in-app-review-config';

export const useInAppReviewConfig = () => {
  const config = useSyncExternalStore(subscribeInAppReviewConfig, getInAppReviewConfig);
  const isReady = useSyncExternalStore(subscribeInAppReviewConfig, isInAppReviewConfigReady);

  useEffect(() => {
    void loadInAppReviewConfig();
  }, []);

  return { config, isReady };
};
