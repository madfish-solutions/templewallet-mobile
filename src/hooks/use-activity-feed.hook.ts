import { useIsFocused } from '@react-navigation/native';
import { ChainIds } from '@taquito/taquito';
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  ActivityFeedController,
  ActivityFeedFilter,
  ActivityFeedSource,
  ActivityFeedSourceFailure,
  ActivityFeedState,
  createActivityFeedController,
  createEvmActivitySource,
  createTezosActivitySource,
  SourceCursor
} from 'src/activity/feed';
import { Activity } from 'src/activity/types';
import { EVM_ADDRESS_PLACEHOLDER } from 'src/config/wallet.const';
import { TempleChainKind } from 'src/enums/temple-chain-kind.enum';
import { useAppStateStatus } from 'src/hooks/use-app-state-status.hook';
import { useHarvestEvmActivityMetadata } from 'src/hooks/use-harvest-evm-activity-metadata.hook';
import { useLoadTezosActivityMetadata } from 'src/hooks/use-load-tezos-activity-metadata.hook';
import { useAccountAddressForEvm, useAccountAddressForTezos } from 'src/store/wallet/wallet-selectors';
import { showErrorToast } from 'src/toast/toast.utils';
import { useAnalytics } from 'src/utils/analytics/use-analytics.hook';
import { putToCappedCache } from 'src/utils/capped-cache.utils';
import { ETHERLINK_MAINNET_CHAIN_ID } from 'src/utils/rpc/rpc-list';

const MAX_SESSION_SNAPSHOTS = 7;

// Survives screen unmounts: a re-open paints the previous rows instantly while the sources reload behind them.
// Keyed per account+filter, so stacked screens (Activity + token page) keep their own snapshots
const sessionFeedSnapshots = new Map<string, Activity[]>();

const toFilterKey = (filter: ActivityFeedFilter | undefined): string => {
  if (!filter) {
    return '';
  }

  return filter.chainKind === TempleChainKind.Tezos
    ? `${filter.chainKind}:${filter.assetSlug ?? ''}`
    : `${filter.chainKind}:${filter.contract ?? ''}`;
};

const toSessionKey = (accountKey: string, filter: ActivityFeedFilter | undefined): string =>
  `${accountKey}|${toFilterKey(filter)}`;

const isNetworkOnlyFilter = (filter: ActivityFeedFilter): boolean =>
  filter.chainKind === TempleChainKind.Tezos ? filter.assetSlug == null : filter.contract == null;

const toNewestTimestamp = (activities: Activity[]): number => activities.at(0)?.addedAt ?? 0;

const getSessionSnapshotActivities = (accountKey: string, filter: ActivityFeedFilter | undefined): Activity[] => {
  const snapshot = sessionFeedSnapshots.get(toSessionKey(accountKey, filter)) ?? [];

  if (!filter || !isNetworkOnlyFilter(filter)) {
    return snapshot;
  }

  const unfilteredSnapshot = sessionFeedSnapshots.get(toSessionKey(accountKey, undefined)) ?? [];
  const fromUnfiltered = unfilteredSnapshot.filter(activity => activity.chain === filter.chainKind);

  return toNewestTimestamp(fromUnfiltered) > toNewestTimestamp(snapshot) ? fromUnfiltered : snapshot;
};

const buildInitialFeedState = (accountKey: string, filter: ActivityFeedFilter | undefined): ActivityFeedState => {
  const snapshotActivities = getSessionSnapshotActivities(accountKey, filter);

  return {
    activities: snapshotActivities,
    isInitialLoading: snapshotActivities.length === 0,
    isLoadingMore: false,
    isEmpty: false,
    isAllErrored: false,
    isAllLoaded: false
  };
};

interface ActivityFeedAddresses {
  tezosAddress: string | undefined;
  evmAddress: HexString | undefined;
}

export const useActivityFeedAddresses = (): ActivityFeedAddresses => {
  const tezosAddress = useAccountAddressForTezos();
  const evmAddress = useAccountAddressForEvm();

  return { tezosAddress, evmAddress: evmAddress === EVM_ADDRESS_PLACEHOLDER ? undefined : evmAddress };
};

export const useActivityFeed = (filter?: ActivityFeedFilter) => {
  const { tezosAddress, evmAddress } = useActivityFeedAddresses();
  const isFocused = useIsFocused();
  const { trackErrorEvent } = useAnalytics();

  const filterKey = toFilterKey(filter);
  const accountKey = `${tezosAddress ?? ''}:${evmAddress ?? ''}`;
  const sessionKey = toSessionKey(accountKey, filter);

  const [feedState, setFeedState] = useState<ActivityFeedState>(() => buildInitialFeedState(accountKey, filter));
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [renderedSessionKey, setRenderedSessionKey] = useState(sessionKey);

  // Reset before paint on an account/filter change, so the previous account's rows never flash
  if (renderedSessionKey !== sessionKey) {
    setRenderedSessionKey(sessionKey);
    setFeedState(buildInitialFeedState(accountKey, filter));
    setIsRefreshing(false);
  }

  const controllerRef = useRef<ActivityFeedController | undefined>(undefined);
  const isFocusedRef = useRef(isFocused);
  isFocusedRef.current = isFocused;
  const trackErrorEventRef = useRef(trackErrorEvent);
  trackErrorEventRef.current = trackErrorEvent;
  const filterRef = useRef(filter);
  filterRef.current = filter;
  const sessionKeyRef = useRef(sessionKey);
  sessionKeyRef.current = sessionKey;
  const renderedActivitiesRef = useRef(feedState.activities);
  renderedActivitiesRef.current = feedState.activities;

  const handleStateChange = useCallback((controllerSessionKey: string, state: ActivityFeedState) => {
    // The session key advances on render, the controller only in the setup effect: in between, a late
    // callback of the old cycle must not publish the old account's state under the new key
    if (controllerSessionKey !== sessionKeyRef.current) {
      return;
    }

    if (state.activities.length > 0) {
      putToCappedCache(sessionFeedSnapshots, controllerSessionKey, state.activities, MAX_SESSION_SNAPSHOTS);
    }

    setFeedState(state);
  }, []);

  const handleSourceFailure = useCallback(
    ({ chain, error, isFirstPage, isFirstFailureInCycle }: ActivityFeedSourceFailure) => {
      trackErrorEventRef.current(
        isFirstPage ? 'InitialLoadActivityFeedError' : 'LoadMoreActivityFeedError',
        error,
        [],
        { chain }
      );

      if (isFirstFailureInCycle) {
        showErrorToast({
          description: `${chain === TempleChainKind.Tezos ? 'Tezos' : 'Etherlink'} activity is unavailable`
        });
      }
    },
    []
  );

  useEffect(() => {
    const currentFilter = filterRef.current;
    const controllerSessionKey = sessionKeyRef.current;
    const sources: ActivityFeedSource<SourceCursor>[] = [];

    if (tezosAddress && (!currentFilter || currentFilter.chainKind === TempleChainKind.Tezos)) {
      sources.push(
        createTezosActivitySource(
          tezosAddress,
          ChainIds.MAINNET,
          currentFilter?.chainKind === TempleChainKind.Tezos ? currentFilter.assetSlug : undefined
        )
      );
    }

    if (evmAddress && (!currentFilter || currentFilter.chainKind === TempleChainKind.EVM)) {
      sources.push(
        createEvmActivitySource(
          evmAddress,
          ETHERLINK_MAINNET_CHAIN_ID,
          currentFilter?.chainKind === TempleChainKind.EVM ? currentFilter.contract : undefined
        )
      );
    }

    const controller = createActivityFeedController({
      sources,
      initialStaleActivities: renderedActivitiesRef.current,
      onStateChange: state => handleStateChange(controllerSessionKey, state),
      onSourceFailure: handleSourceFailure
    });
    controllerRef.current = controller;
    controller.start();

    return () => controller.destroy();
  }, [accountKey, filterKey, evmAddress, handleSourceFailure, handleStateChange, tezosAddress]);

  const handleRefresh = useCallback(() => {
    const controller = controllerRef.current;

    setIsRefreshing(true);
    (controller?.refresh() ?? Promise.resolve()).finally(() => {
      if (controllerRef.current === controller) {
        setIsRefreshing(false);
      }
    });
  }, []);

  const refreshIfStale = useCallback(() => {
    if (isFocusedRef.current) {
      controllerRef.current?.refreshIfStale();
    }
  }, []);

  useEffect(() => {
    if (isFocused) {
      refreshIfStale();
    }
  }, [isFocused, refreshIfStale]);

  useAppStateStatus({
    onAppActiveState: refreshIfStale
  });

  const handleLoadMore = useCallback(() => controllerRef.current?.loadMore() ?? Promise.resolve(), []);

  useHarvestEvmActivityMetadata(feedState.activities, accountKey);
  useLoadTezosActivityMetadata(feedState.activities, accountKey);

  return { ...feedState, feedKey: sessionKey, isRefreshing, handleLoadMore, handleRefresh };
};
