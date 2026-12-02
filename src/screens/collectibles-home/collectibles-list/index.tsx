import BigNumber from 'bignumber.js';
import React, { FC, memo, useCallback, useMemo } from 'react';
import { ListRenderItem, useWindowDimensions, View } from 'react-native';
import { isTablet } from 'react-native-device-info';
import Animated, { ScrollHandlerProcessed } from 'react-native-reanimated';

import { ActivityIndicator } from 'src/components/activity-indicator';
import { DataPlaceholder } from 'src/components/data-placeholder/data-placeholder';
import {
  SCREEN_HORIZONTAL_PADDING,
  useScreenContainerStyles
} from 'src/components/screen-container/screen-container.styles';
import { SIDEBAR_WIDTH } from 'src/config/styles';
import { LIMIT_NFT_FEATURES } from 'src/config/system';
import { TempleChainKind } from 'src/enums/temple-chain-kind.enum';
import { useAreMetadatasLoadingSelector } from 'src/store/tokens-metadata/tokens-metadata-selectors';
import { formatSize } from 'src/styles/format-size';
import { DisplayedCollectible } from 'src/utils/assets/types';
import { toChainAssetSlug } from 'src/utils/chain-asset-slug';
import { createGetItemLayout } from 'src/utils/flat-list.utils';
import { setTestID } from 'src/utils/test-id.utils';

import { useCollectiblesGridStyles } from '../styles';

import { CollectibleItem } from './collectible-item';
import { useCollectibleItemStyles } from './collectible-item/styles';
import { CollectiblesListSelectors } from './collectibles-list.selectors';
import { CollectiblesListStyles, GRID_GAP, LIST_EDGE_HEIGHT } from './styles';

interface Props {
  collectibles: DisplayedCollectible[];
  showInfo: boolean;
  onScroll: ScrollHandlerProcessed;
}

const ITEMS_PER_ROW = 3;
const INITIAL_ROWS_TO_RENDER = 4;
const GRID_GAPS_TOTAL_WIDTH = GRID_GAP * (ITEMS_PER_ROW - 1);

const keyExtractor = (item: DisplayedCollectible) =>
  item.chainKind === TempleChainKind.EVM ? toChainAssetSlug(item, item.slug) : item.slug;

const getCollectibleBalance = (collectible: DisplayedCollectible) =>
  collectible.chainKind === TempleChainKind.EVM ? collectible.balance : collectible.asset.balance;

export const CollectiblesList = memo<Props>(({ collectibles, showInfo, onScroll }) => {
  const screenStyles = useScreenContainerStyles();
  const itemStyles = useCollectibleItemStyles();

  const isSyncing = useAreMetadatasLoadingSelector();

  const sortedCollectibles = useMemo(
    () =>
      [...collectibles].sort(
        (a, b) => new BigNumber(getCollectibleBalance(b)).comparedTo(getCollectibleBalance(a)) ?? 0
      ),
    [collectibles]
  );

  const { width: windowWidth } = useWindowDimensions();

  const itemSize = useMemo(() => {
    const gridWidth = isTablet()
      ? windowWidth - (SIDEBAR_WIDTH + formatSize(51))
      : windowWidth - 2 * SCREEN_HORIZONTAL_PADDING;

    return (gridWidth - GRID_GAPS_TOTAL_WIDTH) / ITEMS_PER_ROW;
  }, [windowWidth]);

  const getItemLayout = useMemo(() => {
    const itemLayout = createGetItemLayout<DisplayedCollectible>(
      showInfo
        ? itemSize +
            itemStyles.description.paddingTop +
            itemStyles.description.paddingBottom +
            itemStyles.name.fontSize +
            itemStyles.price.fontSize
        : itemSize,
      GRID_GAP
    );

    return (data: ArrayLike<DisplayedCollectible> | null | undefined, index: number) => {
      const item = itemLayout(data, index);

      return { ...item, offset: item.offset + LIST_EDGE_HEIGHT };
    };
  }, [showInfo, itemSize, itemStyles]);

  const renderItem: ListRenderItem<DisplayedCollectible> = useCallback(
    ({ item: collectible, index }) => {
      const style = (index + 1) % ITEMS_PER_ROW !== 0 ? CollectiblesListStyles.marginRight : undefined;

      return <CollectibleItem collectible={collectible} showInfo={showInfo} size={itemSize} style={style} />;
    },
    [itemSize, showInfo]
  );

  return (
    <Animated.FlatList
      {...setTestID(CollectiblesListSelectors.list)}
      data={sortedCollectibles}
      numColumns={ITEMS_PER_ROW}
      initialNumToRender={INITIAL_ROWS_TO_RENDER}
      renderItem={renderItem}
      keyExtractor={keyExtractor}
      getItemLayout={getItemLayout}
      style={screenStyles.scrollView}
      contentContainerStyle={screenStyles.scrollViewContentContainer}
      ListHeaderComponent={<ListEdge testID={CollectiblesListSelectors.listStart} />}
      ListFooterComponent={<ListFooterComponent empty={sortedCollectibles.length < 1} isSyncing={isSyncing} />}
      onScroll={onScroll}
      scrollEventThrottle={16}
    />
  );
});

const ListEdge: FC<{ testID: string }> = ({ testID }) => (
  <View collapsable={false} style={CollectiblesListStyles.listEdge} {...setTestID(testID)} />
);

const ListFooterComponent: FC<{ empty: boolean; isSyncing: boolean }> = ({ empty, isSyncing }) => {
  if (empty) {
    return isSyncing ? (
      <Spinner />
    ) : (
      <DataPlaceholder text={`Not found any ${LIMIT_NFT_FEATURES ? 'collectible' : 'NFT'}`} />
    );
  }

  return isSyncing ? <Spinner /> : <ListEdge testID={CollectiblesListSelectors.listEnd} />;
};

const Spinner = () => {
  const styles = useCollectiblesGridStyles();

  return (
    <View style={styles.loader}>
      <ActivityIndicator size="large" style={styles.loader} />
    </View>
  );
};
