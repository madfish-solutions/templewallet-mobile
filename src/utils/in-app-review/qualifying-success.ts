import { recordQualifyingSuccessAction } from 'src/store/settings/settings-actions';

import { getInAppReviewConfig } from './in-app-review-config-store';
import { hasSessionError } from './in-app-review-session';
import { QualifyingOperation } from './in-app-review.types';

export const buildQualifyingSuccessAction = (operation: QualifyingOperation) => {
  const config = getInAppReviewConfig();

  if (!config.enabled || !config.operations[operation]) {
    return null;
  }

  return recordQualifyingSuccessAction({ operation, armPrompt: !hasSessionError() });
};
