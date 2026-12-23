import { getRemoteConfig, getValue } from '@react-native-firebase/remote-config';
import { useFocusEffect } from '@react-navigation/native';
import React, { FC, useCallback, useEffect, useState } from 'react';
import { Text } from 'react-native';
import InAppReview from 'react-native-in-app-review';

import { ButtonMedium } from 'src/components/button/button-medium/button-medium';
import { IconNameEnum } from 'src/components/icon/icon-name.enum';
import { useInAppReviewConfig } from 'src/hooks/use-in-app-review-config.hook';
import { useShouldShowNewsletterModalSelector } from 'src/store/newsletter/newsletter-selectors';
import { useHasSeenRewardsAnnouncementSelector } from 'src/store/rewards/rewards-selectors';
import { useHasSeenSaplingAnnouncementSelector } from 'src/store/sapling';
import {
  useApplicationOpenCounterSelector,
  useIsAnyBackupMadeSelector,
  useLastReviewRequestedAtSelector,
  usePendingReviewOperationSelector,
  useQualifyingSuccessCountSelector
} from 'src/store/settings/settings-selectors';
import { formatDateOutput } from 'src/utils/date.utils';
import {
  canRequestInAppReview,
  IN_APP_REVIEW_CONFIG_KEY,
  MS_IN_DAY
} from 'src/utils/in-app-review/in-app-review-config';
import { inAppReviewConfigFetchError } from 'src/utils/in-app-review/in-app-review-config-store';
import {
  getIsFirstWalletSession,
  hasReviewBeenAttemptedThisSession,
  hasSessionError,
  subscribeSessionError
} from 'src/utils/in-app-review/in-app-review-session';
import { QUALIFYING_OPERATIONS } from 'src/utils/in-app-review/in-app-review.types';
import { forceRefetchInAppReviewConfig } from 'src/utils/in-app-review/load-in-app-review-config';
import { readInstallTime } from 'src/utils/in-app-review/read-install-time';
import { isString } from 'src/utils/is-string';

import { StatsRow } from './async-storage-details/stats-row';
import { useAsyncStorageDetailsStyles } from './async-storage-details/styles';

interface SessionSnapshot {
  isFirstSession: boolean;
  sessionHasError: boolean;
  reviewAttemptedThisSession: boolean;
  nativeReviewAvailable: boolean;
}

const yesNo = (value: boolean) => (value ? 'yes' : 'no');

const formatDays = (fromMs: number, nowMs: number) => ((nowMs - fromMs) / MS_IN_DAY).toFixed(1);

const formatOptionalTime = (value: number | null | undefined) => {
  if (value === undefined) {
    return 'loading';
  }

  if (value == null) {
    return 'unavailable';
  }

  return formatDateOutput(value);
};

const formatInstallAge = (installTimeMs: number | null | undefined, nowMs: number, minInstallAgeDays: number) => {
  if (installTimeMs === undefined) {
    return 'loading';
  }

  if (installTimeMs == null) {
    return 'unavailable';
  }

  return `${formatDays(installTimeMs, nowMs)} / ${minInstallAgeDays} days`;
};

// Firebase errors have only non-enumerable fields, so `JSON.stringify` turns them into '{}'
const formatFetchError = (error: unknown) => {
  if (error == null) {
    return 'none';
  }

  if (error instanceof Error) {
    const nativeMessage = 'nativeErrorMessage' in error ? error.nativeErrorMessage : undefined;

    return [error.message, nativeMessage].filter(isString).join('; ');
  }

  return JSON.stringify(error);
};

const readNativeReviewAvailable = () => {
  try {
    return InAppReview.isAvailable();
  } catch {
    return false;
  }
};

const readSessionSnapshot = (): SessionSnapshot => ({
  isFirstSession: getIsFirstWalletSession(),
  sessionHasError: hasSessionError(),
  reviewAttemptedThisSession: hasReviewBeenAttemptedThisSession(),
  nativeReviewAvailable: readNativeReviewAvailable()
});

export const InAppReviewDebug: FC = () => {
  const styles = useAsyncStorageDetailsStyles();
  const { config, isReady } = useInAppReviewConfig();
  const qualifyingSuccessCount = useQualifyingSuccessCountSelector();
  const pendingReviewOperation = usePendingReviewOperationSelector();
  const lastReviewRequestedAt = useLastReviewRequestedAtSelector();
  const applicationOpenCount = useApplicationOpenCounterSelector();
  const shouldShowNewsletterModal = useShouldShowNewsletterModalSelector();
  const isAnyBackupMade = useIsAnyBackupMadeSelector();
  const hasSeenSaplingAnnouncement = useHasSeenSaplingAnnouncementSelector();
  const hasSeenRewardsAnnouncement = useHasSeenRewardsAnnouncementSelector();
  const [installTimeMs, setInstallTimeMs] = useState<number | null | undefined>(undefined);
  const [session, setSession] = useState(readSessionSnapshot);

  const announcementPending =
    (shouldShowNewsletterModal && isAnyBackupMade) || !hasSeenSaplingAnnouncement || !hasSeenRewardsAnnouncement;

  useEffect(
    () =>
      subscribeSessionError(() => {
        setSession(current => ({ ...current, sessionHasError: true }));
      }),
    []
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;

      setSession(readSessionSnapshot());
      void readInstallTime().then(value => {
        if (active) {
          setInstallTimeMs(value);
        }
      });

      return () => {
        active = false;
      };
    }, [])
  );

  const nowMs = Date.now();
  const sinceLastRequest =
    lastReviewRequestedAt == null
      ? 'never'
      : `${formatDays(lastReviewRequestedAt, nowMs)} / ${config.cooldownDays} days`;
  const gatesPass =
    installTimeMs !== undefined &&
    canRequestInAppReview({
      config,
      successfulOperationCount: qualifyingSuccessCount,
      installTimeMs,
      nowMs,
      isFirstSession: session.isFirstSession,
      sessionHasError: session.sessionHasError,
      lastReviewRequestedAt,
      pendingOperation: pendingReviewOperation,
      reviewAttemptedThisSession: session.reviewAttemptedThisSession
    });
  const walletWouldRequest =
    installTimeMs === undefined ? 'waiting for install time' : yesNo(isReady && !announcementPending && gatesPass);

  return (
    <>
      <Text style={styles.title}>In-app review</Text>
      <StatsRow name="Wallet would request" value={walletWouldRequest} />
      <StatsRow name="Native review API available" value={yesNo(session.nativeReviewAvailable)} />
      <StatsRow name="Remote config ready" value={yesNo(isReady)} />
      <StatsRow name="Feature enabled" value={yesNo(config.enabled)} />
      <StatsRow name="Successful operations" value={`${qualifyingSuccessCount} / ${config.minSuccessfulOperations}`} />
      <StatsRow name="Installed" value={formatOptionalTime(installTimeMs)} />
      <StatsRow name="Install age" value={formatInstallAge(installTimeMs, nowMs, config.minInstallAgeDays)} />
      <StatsRow
        name="Last review requested"
        value={lastReviewRequestedAt == null ? 'never' : formatDateOutput(lastReviewRequestedAt)}
      />
      <StatsRow name="Since last request" value={sinceLastRequest} />
      <StatsRow name="Pending operation" value={pendingReviewOperation ?? 'none'} />
      <StatsRow
        name="Pending operation enabled"
        value={pendingReviewOperation == null ? 'n/a' : yesNo(config.operations[pendingReviewOperation])}
      />
      <StatsRow name="Persisted open count" value={String(applicationOpenCount)} />
      <StatsRow name="Treated as first session" value={yesNo(session.isFirstSession)} />
      <StatsRow name="Error toast this process" value={yesNo(session.sessionHasError)} />
      <StatsRow name="Review attempted this process" value={yesNo(session.reviewAttemptedThisSession)} />
      <StatsRow name="Announcement modal pending" value={yesNo(announcementPending)} />
      {QUALIFYING_OPERATIONS.map(operation => (
        <StatsRow key={operation} name={operation} value={config.operations[operation] ? 'enabled' : 'disabled'} />
      ))}
      <StatsRow name="Fetch error" value={formatFetchError(inAppReviewConfigFetchError())} />
      {isReady && <RemoteConfigDetails />}
      <ButtonMedium
        title="Force refetch config"
        iconName={IconNameEnum.RetryIcon}
        onPress={forceRefetchInAppReviewConfig}
      />
    </>
  );
};

const RemoteConfigDetails: FC = () => {
  const remoteConfig = getRemoteConfig();
  const { lastFetchStatus, fetchTimeMillis } = remoteConfig;
  const rawConfig = getValue(remoteConfig, IN_APP_REVIEW_CONFIG_KEY);

  return (
    <>
      <StatsRow name="Last fetch status" value={lastFetchStatus} />
      <StatsRow
        name="Last successful fetch"
        value={fetchTimeMillis > 0 ? new Date(fetchTimeMillis).toISOString() : 'never'}
      />
      <StatsRow name="Raw config source" value={rawConfig.getSource()} />
      <StatsRow name="Raw config" value={rawConfig.asString()} />
    </>
  );
};
