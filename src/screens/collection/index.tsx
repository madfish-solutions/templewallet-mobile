import React, { FC, memo, useCallback, useMemo } from 'react';
import { ListRenderItem, ViewToken, ScrollView, View, ActivityIndicator } from 'react-native';
import { FlatList } from 'react-native-gesture-handler';

import { DataPlaceholder } from 'src/components/data-placeholder/data-placeholder';
import { DeadEndBoundaryError } from 'src/components/error-boundary';
import { LIMIT_NFT_FEATURES } from 'src/config/system';
import { useInnerScreenProgress } from 'src/hooks/use-inner-screen-progress';
import { useQualifyingNavigationClose } from 'src/hooks/use-qualifying-navigation-close.hook';
import { ScreensEnum } from 'src/navigator/enums/screens.enum';
import { useScreenParams } from 'src/navigator/hooks/use-navigation.hook';
import { useAccountAddressForTezos } from 'src/store/wallet/wallet-selectors';
import { formatSize } from 'src/styles/format-size';
import { CollectionItemInterface } from 'src/token/interfaces/collectible-interfaces.interface';
import { isDefined } from 'src/utils/is-defined';
import { setTestID } from 'src/utils/test-id.utils';

import { CollectionCollectibleItem } from './collection-collectible-item';
import { CollectionSelectors } from './selectors';
import { useCollectionStyles, useCollectionClosingComponentStyles } from './styles';
import { useCollectionItemsLoading } from './use-items-loading';
import { ITEM_WIDTH, GAP_SIZE } from './utils';

const VIEWABILITY_CONFIG = {
  itemVisiblePercentThreshold: 50,
  minimumViewTime: 0
};

const keyExtractor = (item: CollectionItemInterface) => `${item.address}_${item.id}`;

export const Collection = memo(() => {
  const styles = useCollectionStyles();
  const tezosAddress = useAccountAddressForTezos();

  useQualifyingNavigationClose('collection_closed');

  if (!tezosAddress) {
    throw new DeadEndBoundaryError();
  }

  const { collectionContract, galleryPk } = useScreenParams<ScreensEnum.Collection>();

  const { collectibles, isLoading, collectionSize, loadMore } = useCollectionItemsLoading(
    collectionContract,
    tezosAddress,
    galleryPk
  );

  const { setInnerScreenIndex } = useInnerScreenProgress(collectionSize ?? collectibles.length, false, true);

  const onViewableItemsChanged = useCallback((info: { viewableItems: ViewToken[] }) => {
    const index = info.viewableItems[0]?.index;
    if (isDefined(index)) {
      setInnerScreenIndex(index);
    }
  }, []);

  const snapToInterval = useMemo(() => formatSize(ITEM_WIDTH) + formatSize(GAP_SIZE), []);

  const renderItem: ListRenderItem<CollectionItemInterface> = useCallback(
    ({ item, index }) => (
      <CollectionCollectibleItem
        item={item}
        collectionContract={collectionContract}
        accountPkh={tezosAddress}
        isFirst={index === 0}
        isLast={index === collectibles.length - 1}
      />
    ),
    [tezosAddress, collectibles.length, collectionContract]
  );

  const onEndReached = useCallback(() => {
    if (collectibles.length) {
      loadMore();
    }
  }, [collectibles.length, loadMore]);

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.scrollViewContainer}>
      <FlatList
        {...setTestID(CollectionSelectors.list)}
        contentContainerStyle={styles.contentContainerStyle}
        data={collectibles}
        renderItem={renderItem}
        horizontal
        showsHorizontalScrollIndicator={false}
        onViewableItemsChanged={onViewableItemsChanged}
        removeClippedSubviews={true}
        snapToInterval={snapToInterval}
        viewabilityConfig={VIEWABILITY_CONFIG}
        decelerationRate={0}
        scrollEventThrottle={16}
        disableIntervalMomentum
        keyExtractor={keyExtractor}
        onEndReached={onEndReached}
        initialNumToRender={3}
        onEndReachedThreshold={0.5}
        windowSize={3}
        ListFooterComponent={<ListFooterComponent empty={collectibles.length < 1} isLoading={isLoading} />}
      />
    </ScrollView>
  );
});

const ListFooterComponent: FC<{ empty: boolean; isLoading: boolean }> = ({ empty, isLoading }) => {
  const styles = useCollectionClosingComponentStyles();

  if (empty) {
    return isLoading ? (
      <View style={styles.loader}>
        <ActivityIndicator size="large" />
      </View>
    ) : (
      <View style={styles.emptyContainer}>
        <DataPlaceholder text={`Not found any ${LIMIT_NFT_FEATURES ? 'collectible' : 'NFT'}`} />
      </View>
    );
  }

  return isLoading ? (
    <View style={styles.loader}>
      <ActivityIndicator size="large" />
    </View>
  ) : null;
};
