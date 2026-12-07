import React, { useMemo, useState } from 'react';
import { View } from 'react-native';

import type { ActivityFeedFilter } from 'src/activity/feed';
import { ActivityFeedList } from 'src/components/activity-feed/activity-feed-list';
import { AssetNetworkFilter } from 'src/components/asset-network-filter/asset-network-filter';
import { TempleChainKind } from 'src/enums/temple-chain-kind.enum';
import { useActivityFeed, useActivityFeedAddresses } from 'src/hooks/use-activity-feed.hook';
import { NetworkFilter } from 'src/hooks/use-asset-selection';
import { ScreensEnum } from 'src/navigator/enums/screens.enum';
import { usePageAnalytic } from 'src/utils/analytics/use-analytics.hook';

import { useActivityStyles } from './activity.styles';

const toActivityFeedFilter = (networkFilter: NetworkFilter): ActivityFeedFilter | undefined => {
  switch (networkFilter) {
    case 'all':
      return undefined;
    case TempleChainKind.Tezos:
      return { chainKind: TempleChainKind.Tezos };
    case TempleChainKind.EVM:
      return { chainKind: TempleChainKind.EVM };
  }
};

export const Activity = () => {
  const styles = useActivityStyles();
  const { tezosAddress, evmAddress } = useActivityFeedAddresses();
  const [networkFilter, setNetworkFilter] = useState<NetworkFilter>('all');

  const isMultichain = Boolean(tezosAddress) && Boolean(evmAddress);

  const {
    activities,
    feedKey,
    isInitialLoading,
    isLoadingMore,
    isEmpty,
    isAllErrored,
    isAllLoaded,
    isRefreshing,
    handleLoadMore,
    handleRefresh
  } = useActivityFeed(toActivityFeedFilter(isMultichain ? networkFilter : 'all'));

  usePageAnalytic(ScreensEnum.Activity);

  const networkFilterHeader = useMemo(
    () =>
      isMultichain ? (
        <View style={styles.filterContainer}>
          <AssetNetworkFilter value={networkFilter} onChange={setNetworkFilter} />
        </View>
      ) : undefined,
    [isMultichain, networkFilter, styles]
  );

  return (
    <ActivityFeedList
      activities={activities}
      feedKey={feedKey}
      isInitialLoading={isInitialLoading}
      isEmpty={isEmpty}
      isAllErrored={isAllErrored}
      isAllLoaded={isAllLoaded}
      isLoadingMore={isLoadingMore}
      isRefreshing={isRefreshing}
      withPromotion
      belowPromotionComponent={networkFilterHeader}
      onEndReached={handleLoadMore}
      onRefresh={handleRefresh}
      pageName="Activity"
    />
  );
};
