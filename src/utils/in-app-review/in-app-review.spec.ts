import {
  canRequestInAppReview,
  DEFAULT_IN_APP_REVIEW_CONFIG,
  MS_IN_DAY,
  parseInAppReviewConfig
} from './in-app-review-config';
import { InAppReviewEligibilityInput } from './in-app-review.types';

const NOW = 1700000000000;

const eligibleInput = (): InAppReviewEligibilityInput => ({
  config: DEFAULT_IN_APP_REVIEW_CONFIG,
  successfulOperationCount: 2,
  installTimeMs: NOW - 3 * MS_IN_DAY,
  nowMs: NOW,
  isFirstSession: false,
  sessionHasError: false,
  lastReviewRequestedAt: null,
  pendingOperation: 'send',
  reviewAttemptedThisSession: false
});

describe('parseInAppReviewConfig', () => {
  it('uses defaults when the payload is missing or invalid', () => {
    expect(parseInAppReviewConfig(undefined)).toEqual(DEFAULT_IN_APP_REVIEW_CONFIG);
    expect(parseInAppReviewConfig('')).toEqual(DEFAULT_IN_APP_REVIEW_CONFIG);
    expect(parseInAppReviewConfig('not-json')).toEqual(DEFAULT_IN_APP_REVIEW_CONFIG);
    expect(parseInAppReviewConfig('[]')).toEqual(DEFAULT_IN_APP_REVIEW_CONFIG);
    expect(parseInAppReviewConfig('4')).toEqual(DEFAULT_IN_APP_REVIEW_CONFIG);
  });

  it('keeps valid fields and falls back when a field is missing or the wrong type', () => {
    expect(
      parseInAppReviewConfig(
        JSON.stringify({
          enabled: false,
          minSuccessfulOperations: '2',
          minInstallAgeDays: -1,
          operations: { send: false, swap: 'yes' }
        })
      )
    ).toEqual({
      ...DEFAULT_IN_APP_REVIEW_CONFIG,
      enabled: false,
      operations: {
        ...DEFAULT_IN_APP_REVIEW_CONFIG.operations,
        send: false
      }
    });
  });

  it('reads a complete remote payload', () => {
    const remote = {
      enabled: true,
      minSuccessfulOperations: 4,
      minInstallAgeDays: 7,
      cooldownDays: 30,
      operations: {
        send: true,
        swap: false,
        delegate: true,
        rebalance: false,
        nft_page_closed: true,
        collection_closed: false,
        app_share: true,
        nft_share: false
      }
    };

    expect(parseInAppReviewConfig(JSON.stringify(remote))).toEqual(remote);
  });
});

describe('canRequestInAppReview', () => {
  it('allows a request when every gate passes', () => {
    expect(canRequestInAppReview(eligibleInput())).toBe(true);
  });

  it('blocks the first success, a young install, the first session, a session error, and an attempt already made', () => {
    expect(canRequestInAppReview({ ...eligibleInput(), successfulOperationCount: 1 })).toBe(false);
    expect(canRequestInAppReview({ ...eligibleInput(), installTimeMs: NOW - 3 * MS_IN_DAY + 1 })).toBe(false);
    expect(canRequestInAppReview({ ...eligibleInput(), installTimeMs: null })).toBe(false);
    expect(canRequestInAppReview({ ...eligibleInput(), isFirstSession: true })).toBe(false);
    expect(canRequestInAppReview({ ...eligibleInput(), sessionHasError: true })).toBe(false);
    expect(canRequestInAppReview({ ...eligibleInput(), reviewAttemptedThisSession: true })).toBe(false);
    expect(canRequestInAppReview({ ...eligibleInput(), pendingOperation: null })).toBe(false);
  });

  it('allows an install that is exactly the minimum age old', () => {
    expect(canRequestInAppReview({ ...eligibleInput(), installTimeMs: NOW - 3 * MS_IN_DAY })).toBe(true);
  });

  it('blocks a request inside the cooldown and allows one on the cooldown boundary', () => {
    expect(
      canRequestInAppReview({
        ...eligibleInput(),
        lastReviewRequestedAt: NOW - 120 * MS_IN_DAY + 1
      })
    ).toBe(false);
    expect(
      canRequestInAppReview({
        ...eligibleInput(),
        lastReviewRequestedAt: NOW - 120 * MS_IN_DAY
      })
    ).toBe(true);
  });

  it('blocks a disabled feature and a disabled operation', () => {
    expect(
      canRequestInAppReview({
        ...eligibleInput(),
        config: { ...DEFAULT_IN_APP_REVIEW_CONFIG, enabled: false }
      })
    ).toBe(false);
    expect(
      canRequestInAppReview({
        ...eligibleInput(),
        config: {
          ...DEFAULT_IN_APP_REVIEW_CONFIG,
          operations: { ...DEFAULT_IN_APP_REVIEW_CONFIG.operations, send: false }
        }
      })
    ).toBe(false);
  });
});
