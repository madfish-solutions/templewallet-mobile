import { MS_IN_SECOND, SECONDS_IN_DAY } from 'src/utils/date.utils';

import {
  InAppReviewConfig,
  InAppReviewEligibilityInput,
  QUALIFYING_OPERATIONS,
  QualifyingOperation
} from './in-app-review.types';

export const IN_APP_REVIEW_CONFIG_KEY = 'in_app_review_config';

export const MS_IN_DAY = SECONDS_IN_DAY * MS_IN_SECOND;

const enabledOperations = QUALIFYING_OPERATIONS.reduce((operations, operation) => {
  operations[operation] = true;

  return operations;
}, {} as Record<QualifyingOperation, boolean>);

export const DEFAULT_IN_APP_REVIEW_CONFIG: InAppReviewConfig = {
  enabled: true,
  minSuccessfulOperations: 2,
  minInstallAgeDays: 3,
  cooldownDays: 120,
  operations: enabledOperations
};

const cloneConfig = (config: InAppReviewConfig): InAppReviewConfig => ({
  ...config,
  operations: { ...config.operations }
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const readBoolean = (value: unknown, fallback: boolean) => (typeof value === 'boolean' ? value : fallback);

const readNonNegativeNumber = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback;

export const parseInAppReviewConfig = (raw: string | null | undefined): InAppReviewConfig => {
  if (!raw) {
    return cloneConfig(DEFAULT_IN_APP_REVIEW_CONFIG);
  }

  try {
    const parsed: unknown = JSON.parse(raw);

    if (!isRecord(parsed)) {
      return cloneConfig(DEFAULT_IN_APP_REVIEW_CONFIG);
    }

    const operationsSource = isRecord(parsed.operations) ? parsed.operations : {};
    const operations = QUALIFYING_OPERATIONS.reduce((next, operation) => {
      next[operation] = readBoolean(operationsSource[operation], DEFAULT_IN_APP_REVIEW_CONFIG.operations[operation]);

      return next;
    }, {} as Record<QualifyingOperation, boolean>);

    return {
      enabled: readBoolean(parsed.enabled, DEFAULT_IN_APP_REVIEW_CONFIG.enabled),
      minSuccessfulOperations: readNonNegativeNumber(
        parsed.minSuccessfulOperations,
        DEFAULT_IN_APP_REVIEW_CONFIG.minSuccessfulOperations
      ),
      minInstallAgeDays: readNonNegativeNumber(
        parsed.minInstallAgeDays,
        DEFAULT_IN_APP_REVIEW_CONFIG.minInstallAgeDays
      ),
      cooldownDays: readNonNegativeNumber(parsed.cooldownDays, DEFAULT_IN_APP_REVIEW_CONFIG.cooldownDays),
      operations
    };
  } catch {
    return cloneConfig(DEFAULT_IN_APP_REVIEW_CONFIG);
  }
};

export const canRequestInAppReview = ({
  config,
  successfulOperationCount,
  installTimeMs,
  nowMs,
  isFirstSession,
  sessionHasError,
  lastReviewRequestedAt,
  pendingOperation,
  reviewAttemptedThisSession
}: InAppReviewEligibilityInput) => {
  if (!config.enabled || reviewAttemptedThisSession || sessionHasError || isFirstSession || pendingOperation == null) {
    return false;
  }

  if (!config.operations[pendingOperation]) {
    return false;
  }

  if (successfulOperationCount < config.minSuccessfulOperations) {
    return false;
  }

  if (installTimeMs == null || nowMs - installTimeMs < config.minInstallAgeDays * MS_IN_DAY) {
    return false;
  }

  if (lastReviewRequestedAt != null && nowMs - lastReviewRequestedAt < config.cooldownDays * MS_IN_DAY) {
    return false;
  }

  return true;
};
