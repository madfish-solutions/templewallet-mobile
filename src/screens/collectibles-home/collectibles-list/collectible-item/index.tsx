import BigNumber from 'bignumber.js';
import React, { FC, memo, ReactNode, useCallback, useMemo } from 'react';
import { StyleProp, Text, TouchableOpacity, View, ViewStyle } from 'react-native';

import { objktCurrencies } from 'src/apis/objkt/constants';
import { CollectibleImage } from 'src/components/collectible-image';
import { CryptoLogoNameEnum } from 'src/components/crypto-logo/logo-name.enum';
import { NetworkIcon } from 'src/components/network-icon';
import { TezosCollectibleThumbnail } from 'src/components/tezos-collectible-thumbnail';
import { TempleChainKind } from 'src/enums/temple-chain-kind.enum';
import { ModalsEnum } from 'src/navigator/enums/modals.enum';
import { useNavigateToModal } from 'src/navigator/hooks/use-navigation.hook';
import { useCollectibleDetailsSelector } from 'src/store/collectibles/collectibles-selectors';
import { DisplayedCollectible } from 'src/utils/assets/types';
import { formatNumber } from 'src/utils/format-price';
import { isDefined } from 'src/utils/is-defined';
import { setTestID } from 'src/utils/test-id.utils';
import { mutezToTz } from 'src/utils/tezos.util';

import { CollectiblesListSelectors } from '../collectibles-list.selectors';

import { Balance } from './balance';
import { useCollectibleItemStyles } from './styles';

interface Props {
  collectible: DisplayedCollectible;
  size: number;
  showInfo?: boolean;
  style?: StyleProp<ViewStyle>;
  isFirst?: boolean;
  isLast?: boolean;
}

type TezosCollectible = Extract<DisplayedCollectible, { chainKind: TempleChainKind.Tezos }>;
type EvmCollectible = Extract<DisplayedCollectible, { chainKind: TempleChainKind.EVM }>;
type CommonAdapterProps = Omit<Props, 'collectible'>;

export const CollectibleItem: FC<Props> = props =>
  props.collectible.chainKind === TempleChainKind.EVM ? (
    <EvmCollectibleItem {...props} collectible={props.collectible} />
  ) : (
    <TezosCollectibleItem {...props} collectible={props.collectible} />
  );

const TezosCollectibleItem = memo<CommonAdapterProps & { collectible: TezosCollectible }>(
  ({ collectible, size, showInfo = false, style, isFirst, isLast }) => {
    const navigateToModal = useNavigateToModal();
    const { asset, slug } = collectible;
    const details = useCollectibleDetailsSelector(slug);

    const listing = useMemo(() => {
      const cheapestListing = details?.listingsActive[0];
      if (!cheapestListing) {
        return null;
      }

      const currency = objktCurrencies[cheapestListing.currency_id];
      if (!isDefined(currency)) {
        return null;
      }

      const floorPrice = mutezToTz(new BigNumber(cheapestListing.price), currency.decimals).toNumber();

      return { floorPriceDisplayed: formatNumber(floorPrice), symbol: currency.symbol };
    }, [details]);

    const handleNavigate = useCallback(
      () => navigateToModal(ModalsEnum.CollectibleModal, { chainKind: TempleChainKind.Tezos, slug }),
      [navigateToModal, slug]
    );

    return (
      <CollectibleItemView
        balance={asset.balance}
        displayName={asset.name}
        image={
          <TezosCollectibleThumbnail
            slug={slug}
            size={size}
            artifactUri={asset.artifactUri}
            displayUri={asset.displayUri}
            thumbnailUri={asset.thumbnailUri}
          />
        }
        networkIcon={CryptoLogoNameEnum.Tezos}
        onPress={handleNavigate}
        showInfo={showInfo}
        size={size}
        style={style}
        subtitle={listing ? `Floor: ${listing.floorPriceDisplayed} ${listing.symbol}` : 'Not listed'}
        isFirst={isFirst}
        isLast={isLast}
      />
    );
  }
);

const EvmCollectibleItem = memo<CommonAdapterProps & { collectible: EvmCollectible }>(
  ({ collectible, size, showInfo = false, style, isFirst, isLast }) => {
    const navigateToModal = useNavigateToModal();
    const { metadata, tokenId, balance, slug, chainId } = collectible;

    const handleNavigate = useCallback(
      () => navigateToModal(ModalsEnum.CollectibleModal, { chainKind: TempleChainKind.EVM, chainId, slug }),
      [chainId, navigateToModal, slug]
    );

    return (
      <CollectibleItemView
        balance={balance}
        displayName={metadata?.collectibleName ?? metadata?.name ?? tokenId}
        image={
          <CollectibleImage
            chainKind={TempleChainKind.EVM}
            slug={slug}
            chainId={chainId}
            uri={metadata?.image ?? metadata?.iconURL}
            size={size}
          />
        }
        networkIcon={CryptoLogoNameEnum.Etherlink}
        onPress={handleNavigate}
        showInfo={showInfo}
        size={size}
        style={style}
        subtitle="No value"
        isFirst={isFirst}
        isLast={isLast}
      />
    );
  }
);

interface CollectibleItemViewProps extends Omit<CommonAdapterProps, 'showInfo'> {
  balance?: string;
  displayName: string;
  image: ReactNode;
  networkIcon: CryptoLogoNameEnum;
  onPress: EmptyFn;
  showInfo: boolean;
  subtitle: string;
}

const CollectibleItemView = memo<CollectibleItemViewProps>(
  ({ balance, displayName, image, networkIcon, onPress, showInfo, size, style, subtitle, isFirst, isLast }) => {
    const styles = useCollectibleItemStyles();

    return (
      <TouchableOpacity
        activeOpacity={0.7}
        onPress={onPress}
        style={[styles.root, style, { width: size }]}
        {...setTestID(
          isFirst
            ? CollectiblesListSelectors.firstItem
            : isLast
            ? CollectiblesListSelectors.lastItem
            : CollectiblesListSelectors.item
        )}
      >
        <View style={[styles.image, { width: size, height: size }]}>
          {image}
          {showInfo && isDefined(balance) ? <Balance balance={balance} /> : null}
          <View style={styles.networkBadge}>
            <NetworkIcon name={networkIcon} variant="badge" />
          </View>
        </View>

        {showInfo ? (
          <View style={styles.description}>
            <Text numberOfLines={1} lineBreakMode="tail" style={styles.name}>
              {displayName}
            </Text>
            <Text style={styles.price}>{subtitle}</Text>
          </View>
        ) : null}
      </TouchableOpacity>
    );
  }
);
