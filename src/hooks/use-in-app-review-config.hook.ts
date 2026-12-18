import { useEffect, useState } from 'react';

import {
  getInAppReviewConfig,
  isInAppReviewConfigReady,
  subscribeInAppReviewConfig
} from 'src/utils/in-app-review/in-app-review-config-store';
import { loadInAppReviewConfig } from 'src/utils/in-app-review/load-in-app-review-config';

export const useInAppReviewConfig = () => {
  const [config, setConfig] = useState(getInAppReviewConfig);
  const [isReady, setIsReady] = useState(isInAppReviewConfigReady);

  useEffect(() => {
    const sync = () => {
      setConfig(getInAppReviewConfig());
      setIsReady(isInAppReviewConfigReady());
    };
    const unsubscribe = subscribeInAppReviewConfig(sync);

    void loadInAppReviewConfig();

    return unsubscribe;
  }, []);

  return { config, isReady };
};
