import { useIsFocused } from '@react-navigation/native';
import { useCallback, useEffect, useRef } from 'react';
import { useDispatch } from 'react-redux';

import { useShouldShowNewsletterModalSelector } from 'src/store/newsletter/newsletter-selectors';
import { useHasSeenRewardsAnnouncementSelector } from 'src/store/rewards/rewards-selectors';
import { useHasSeenSaplingAnnouncementSelector } from 'src/store/sapling';
import { clearPendingReviewAction, setLastReviewRequestedAtAction } from 'src/store/settings/settings-actions';
import {
  useIsAnyBackupMadeSelector,
  useLastReviewRequestedAtSelector,
  usePendingReviewOperationSelector,
  useQualifyingSuccessCountSelector
} from 'src/store/settings/settings-selectors';
import { AnalyticsEventCategory } from 'src/utils/analytics/analytics-event.enum';
import { useAnalytics } from 'src/utils/analytics/use-analytics.hook';
import { canRequestInAppReview, MS_IN_DAY } from 'src/utils/in-app-review/in-app-review-config';
import {
  beginReviewCheck,
  finishReviewCheck,
  getIsFirstWalletSession,
  hasReviewBeenAttemptedThisSession,
  hasSessionError,
  markReviewAttempted,
  subscribeSessionError
} from 'src/utils/in-app-review/in-app-review-session';
import { readInstallTime } from 'src/utils/in-app-review/read-install-time';
import { requestInAppReview } from 'src/utils/in-app-review/request-in-app-review';

import { useInAppReviewConfig } from './use-in-app-review-config.hook';

const REVIEW_REQUESTED_EVENT = 'review_requested';

export const useInAppReviewSession = () => {
  const dispatch = useDispatch();

  useInAppReviewConfig();

  useEffect(() => {
    if (hasSessionError()) {
      dispatch(clearPendingReviewAction());
    }

    return subscribeSessionError(() => {
      dispatch(clearPendingReviewAction());
    });
  }, [dispatch]);
};

export const useInAppReviewPrompt = () => {
  const dispatch = useDispatch();
  const isFocused = useIsFocused();
  const { trackEvent } = useAnalytics();
  const { config, isReady } = useInAppReviewConfig();
  const pendingReviewOperation = usePendingReviewOperationSelector();
  const qualifyingSuccessCount = useQualifyingSuccessCountSelector();
  const lastReviewRequestedAt = useLastReviewRequestedAtSelector();
  const shouldShowNewsletterModal = useShouldShowNewsletterModalSelector();
  const isAnyBackupMade = useIsAnyBackupMadeSelector();
  const hasSeenSaplingAnnouncement = useHasSeenSaplingAnnouncementSelector();
  const hasSeenRewardsAnnouncement = useHasSeenRewardsAnnouncementSelector();
  const announcementPending =
    (shouldShowNewsletterModal && isAnyBackupMade) || !hasSeenSaplingAnnouncement || !hasSeenRewardsAnnouncement;

  const latestRef = useRef({
    config,
    isReady,
    isFocused,
    pendingReviewOperation,
    qualifyingSuccessCount,
    lastReviewRequestedAt,
    announcementPending
  });
  latestRef.current = {
    config,
    isReady,
    isFocused,
    pendingReviewOperation,
    qualifyingSuccessCount,
    lastReviewRequestedAt,
    announcementPending
  };

  const tryRequest = useCallback(() => {
    const run = async () => {
      const snapshot = latestRef.current;

      if (
        !snapshot.isFocused ||
        !snapshot.isReady ||
        snapshot.announcementPending ||
        snapshot.pendingReviewOperation == null ||
        !snapshot.config.enabled ||
        !snapshot.config.operations[snapshot.pendingReviewOperation] ||
        snapshot.qualifyingSuccessCount < snapshot.config.minSuccessfulOperations ||
        (snapshot.lastReviewRequestedAt != null &&
          Date.now() - snapshot.lastReviewRequestedAt < snapshot.config.cooldownDays * MS_IN_DAY)
      ) {
        return;
      }

      if (!beginReviewCheck()) {
        return;
      }

      let requested = false;

      try {
        if (hasSessionError()) {
          dispatch(clearPendingReviewAction());

          return;
        }

        const installTimeMs = await readInstallTime();
        const current = latestRef.current;
        const operation = current.pendingReviewOperation;

        if (
          !current.isFocused ||
          !current.isReady ||
          current.announcementPending ||
          operation == null ||
          !canRequestInAppReview({
            config: current.config,
            successfulOperationCount: current.qualifyingSuccessCount,
            installTimeMs,
            nowMs: Date.now(),
            isFirstSession: getIsFirstWalletSession(),
            sessionHasError: hasSessionError(),
            lastReviewRequestedAt: current.lastReviewRequestedAt,
            pendingOperation: operation,
            reviewAttemptedThisSession: hasReviewBeenAttemptedThisSession()
          })
        ) {
          return;
        }

        markReviewAttempted();
        requested = await requestInAppReview();

        if (!requested) {
          return;
        }

        dispatch(setLastReviewRequestedAtAction(Date.now()));
        void trackEvent(REVIEW_REQUESTED_EVENT, AnalyticsEventCategory.General, { operation });
      } finally {
        if (finishReviewCheck() && !requested) {
          void run();
        }
      }
    };

    void run();
  }, [dispatch, trackEvent]);

  // Confirmation is recorded after the user is already back on Wallet, so re-check while focused.
  useEffect(() => {
    if (!isFocused) {
      return;
    }

    tryRequest();
  }, [
    announcementPending,
    config,
    isFocused,
    isReady,
    lastReviewRequestedAt,
    pendingReviewOperation,
    qualifyingSuccessCount,
    tryRequest
  ]);
};
