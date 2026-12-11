import { FlashList, ListRenderItem } from '@shopify/flash-list';
import React, { memo, useCallback, useMemo, useState } from 'react';
import { NativeScrollEvent, NativeSyntheticEvent, Text, View } from 'react-native';

import { Checkbox } from 'src/components/checkbox/checkbox';
import { DataPlaceholder } from 'src/components/data-placeholder/data-placeholder';
import { SearchInput } from 'src/components/search-input/search-input';
import { useFilteredAssetsList } from 'src/hooks/use-filtered-assets-list.hook';
import { dispatch } from 'src/store';
import { switchIsShowCollectibleInfoAction } from 'src/store/settings/settings-actions';
import { useIsShowCollectibleInfoSelector } from 'src/store/settings/settings-selectors';
import { getTokenSlug } from 'src/token/utils/token.utils';
import {
  isEvmCollectibleManageAsset,
  isEvmManageAsset,
  ManageAsset,
  useCurrentAccountCollectibles,
  useCurrentAccountEvmManageAssets
} from 'src/utils/assets/hooks';
import { listPositionTestID, setTestID } from 'src/utils/test-id.utils';
import { isOwnedOrManual } from 'src/utils/tezos.util';

import { ManageAssetsItem } from '../manage-assets-item/manage-assets-item';
import { useManageAssetsStyles } from '../manage-assets.styles';
import { ManageAssetsSelectors } from '../selectors';

const keyExtractor = (item: ManageAsset) => (isEvmManageAsset(item) ? item.assetKey : getTokenSlug(item));

const ListEmptyComponent = <DataPlaceholder text="No collectibles matching search criteria were found" />;

export const ManageCollectibles = memo(() => {
  const styles = useManageAssetsStyles();

  const collectiblesList = useCurrentAccountCollectibles();
  const evmAssets = useCurrentAccountEvmManageAssets();
  const collectibles = useMemo<ManageAsset[]>(
    () => [...collectiblesList.filter(isOwnedOrManual), ...evmAssets.filter(isEvmCollectibleManageAsset)],
    [collectiblesList, evmAssets]
  );
  const { filteredAssetsList, setSearchValue } = useFilteredAssetsList(collectibles);
  const isShowCollectibleInfo = useIsShowCollectibleInfoSelector();
  const [isScrolled, setIsScrolled] = useState(false);

  const handleShowDetailsChange = useCallback(() => void dispatch(switchIsShowCollectibleInfoAction()), []);
  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    setIsScrolled(event.nativeEvent.contentOffset.y > 0);
  }, []);
  const renderItem: ListRenderItem<ManageAsset> = useCallback(
    ({ item, index }) => (
      <ManageAssetsItem
        asset={item}
        testID={listPositionTestID(
          ManageAssetsSelectors.collectiblesItem,
          index === 0,
          index === filteredAssetsList.length - 1
        )}
      />
    ),
    [filteredAssetsList.length]
  );

  return (
    <>
      <View style={styles.searchRow}>
        {isScrolled && <View pointerEvents="none" style={styles.searchRowShadow} />}
        <SearchInput placeholder="Search" onChangeText={setSearchValue} containerStyle={styles.searchInputContainer} />
        <Checkbox value={isShowCollectibleInfo} size={16} onChange={handleShowDetailsChange}>
          <Text style={styles.checkboxText}>Show details</Text>
        </Checkbox>
      </View>

      <FlashList
        data={filteredAssetsList}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        contentContainerStyle={styles.contentContainerStyle}
        ListEmptyComponent={ListEmptyComponent}
        onScroll={handleScroll}
        {...setTestID(ManageAssetsSelectors.collectiblesList)}
      />
    </>
  );
});
