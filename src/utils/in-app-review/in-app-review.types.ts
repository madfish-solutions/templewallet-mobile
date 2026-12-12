export const QUALIFYING_OPERATIONS = [
  'send',
  'swap',
  'delegate',
  'rebalance',
  'nft_page_closed',
  'collection_closed',
  'app_share',
  'nft_share'
] as const;

export type QualifyingOperation = (typeof QUALIFYING_OPERATIONS)[number];

export interface InAppReviewConfig {
  enabled: boolean;
  minSuccessfulOperations: number;
  minInstallAgeDays: number;
  cooldownDays: number;
  operations: Record<QualifyingOperation, boolean>;
}

export interface InAppReviewEligibilityInput {
  config: InAppReviewConfig;
  successfulOperationCount: number;
  installTimeMs: number | null;
  nowMs: number;
  isFirstSession: boolean;
  sessionHasError: boolean;
  lastReviewRequestedAt: number | null;
  pendingOperation: QualifyingOperation | null;
  reviewAttemptedThisSession: boolean;
}
