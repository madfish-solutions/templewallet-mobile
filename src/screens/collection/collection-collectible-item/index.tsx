import { BigNumber } from 'bignumber.js';
import React, { memo, useMemo } from 'react';
import { TouchableOpacity, View, Text } from 'react-native';
import useSWR from 'swr';

import { fetchCollectibleExtraDetails } from 'src/apis/objkt';
import { objktCurrencies } from 'src/apis/objkt/constants';
import { ButtonLargePrimary } from 'src/components/button/button-large/button-large-primary/button-large-primary';
import { ButtonLargeSecondary } from 'src/components/button/button-large/button-large-secondary/button-large-secondary';
import { CollectibleImage } from 'src/components/collectible-image';
import { Divider } from 'src/components/divider/divider';
import { IconV2 } from 'src/components/icon-v2';
import { IconNameV2Enum } from 'src/components/icon-v2/icon-name.enum';
import { APIS_SYNC_INTERVAL } from 'src/config/fixed-times';
import { emptyFn } from 'src/config/general';
import { LIMIT_NFT_FEATURES } from 'src/config/system';
import { TempleChainKind } from 'src/enums/temple-chain-kind.enum';
import { useShareNFT } from 'src/hooks/use-share-nft.hook';
import { ConfirmationTypeEnum } from 'src/interfaces/confirm-payload/confirmation-type.enum';
import { ModalsEnum } from 'src/navigator/enums/modals.enum';
import { useNavigateToModal } from 'src/navigator/hooks/use-navigation.hook';
import { formatSize } from 'src/styles/format-size';
import { CollectionItemInterface } from 'src/token/interfaces/collectible-interfaces.interface';
import { getTokenSlug } from 'src/token/utils/token.utils';
import { isDefined } from 'src/utils/is-defined';
import { formatAssetAmount } from 'src/utils/number.util';
import { SUPPORTED_CONTRACTS, buildBuyCollectibleParams, buildSellCollectibleParams } from 'src/utils/objkt';
import { createTezosToolkit } from 'src/utils/rpc/tezos-toolkit.utils';
import { setTestID } from 'src/utils/test-id.utils';
import { mutezToTz } from 'src/utils/tezos.util';

import { CollectionSelectors } from '../selectors';
import { IMAGE_SIZE, navigateToObjktForBuy } from '../utils';

import { useCollectionCollectibleItemStyles } from './styles';

interface Props {
  item: CollectionItemInterface;
  collectionContract: string;
  accountPkh: string;
  isFirst?: boolean;
  isLast?: boolean;
}

export const CollectionCollectibleItem = memo<Props>(({ item, collectionContract, accountPkh, isFirst, isLast }) => {
  const slug = getTokenSlug(item);

  const styles = useCollectionCollectibleItemStyles();
  const navigateToModal = useNavigateToModal();

  const lastPrice = useMemo(() => {
    const lastDeal = item.lastDeal;

    if (!lastDeal || !isDefined(lastDeal.price)) {
      return '---';
    }

    const currency = objktCurrencies[lastDeal.currency_id];
    if (!currency) {
      return '---';
    }

    const price = formatAssetAmount(mutezToTz(BigNumber(lastDeal.price), currency.decimals));

    return `${price} ${currency.symbol}`;
  }, [item]);

  const { data: extraDetails } = useSWR(
    ['fetchCollectibleExtraDetails', item.address, item.id],
    () => fetchCollectibleExtraDetails(item.address, item.id),
    {
      errorRetryCount: 2,
      refreshInterval: APIS_SYNC_INTERVAL
    }
  );

  const isAccountHolder = useMemo(
    () => item.holders.some(h => h.holder_address === accountPkh && h.quantity > 0),
    [item.holders, accountPkh]
  );

  const firstButton = useMemo(() => {
    if (LIMIT_NFT_FEATURES) {
      return { title: '', onPress: emptyFn };
    }

    if (!isAccountHolder) {
      return {
        title: 'Make offer',
        onPress: () => navigateToObjktForBuy(collectionContract, item.id)
      };
    }

    const takableOffers = extraDetails?.offers_active.filter(o => o.buyer_address !== accountPkh);
    const highestOffer = takableOffers?.length ? takableOffers[takableOffers.length - 1] : null;

    if (!highestOffer) {
      return {
        title: 'No offers yet',
        disabled: true,
        onPress: emptyFn
      };
    }

    const currency = objktCurrencies[highestOffer.currency_id];

    if (!currency) {
      return {
        title: 'Sell',
        disabled: true,
        onPress: emptyFn
      };
    }

    const priceToDisplay = mutezToTz(BigNumber(highestOffer.price), currency.decimals);

    return {
      title: `Sell for ${priceToDisplay} ${currency.symbol}`,
      onPress: () =>
        void buildSellCollectibleParams(
          createTezosToolkit(),
          accountPkh,
          collectionContract,
          item.id,
          highestOffer,
          currency
        ).then(opParams =>
          navigateToModal(ModalsEnum.Confirmation, {
            type: ConfirmationTypeEnum.InternalOperations,
            opParams
          })
        )
    };
  }, [accountPkh, isAccountHolder, collectionContract, item.id, extraDetails?.offers_active, navigateToModal]);

  const secondButton = useMemo(() => {
    if (LIMIT_NFT_FEATURES) {
      return { title: '', onPress: emptyFn };
    }

    if (isAccountHolder) {
      const holdingAmount = item.holders.reduce(
        (acc, curr) => (curr.holder_address === accountPkh ? acc + curr.quantity : acc),
        0
      );
      const listedAmount = item.listingsActive.reduce(
        (acc, curr) => (curr.seller_address === accountPkh ? acc + curr.amount_left : acc),
        0
      );

      if (listedAmount < holdingAmount) {
        return {
          title: 'List',
          onPress: () => navigateToObjktForBuy(collectionContract, item.id)
        };
      }

      return {
        title: 'Listed',
        disabled: true,
        onPress: emptyFn
      };
    }

    const listing = item.listingsActive[0];

    if (!listing) {
      return {
        title: 'Not listed',
        disabled: true,
        onPress: emptyFn
      };
    }

    const isSupportedContract = SUPPORTED_CONTRACTS.includes(listing.marketplace_contract);
    const purchaseCurrency = objktCurrencies[listing.currency_id];

    if (!isSupportedContract || !purchaseCurrency) {
      return {
        title: 'Buy',
        disabled: true,
        onPress: emptyFn
      };
    }

    const priceToDisplay = mutezToTz(new BigNumber(listing.price), purchaseCurrency.decimals);

    return {
      title: `Buy for ${priceToDisplay} ${purchaseCurrency.symbol}`,
      onPress: () =>
        void buildBuyCollectibleParams(createTezosToolkit(), accountPkh, listing, purchaseCurrency).then(opParams =>
          navigateToModal(ModalsEnum.Confirmation, {
            type: ConfirmationTypeEnum.InternalOperations,
            opParams
          })
        )
    };
  }, [accountPkh, isAccountHolder, collectionContract, item.id, item.holders, item.listingsActive, navigateToModal]);

  const handleShare = useShareNFT(slug, item.name, item.description);

  const navigateToCollectibleModal = () =>
    navigateToModal(ModalsEnum.CollectibleModal, { chainKind: TempleChainKind.Tezos, slug });

  const imageSize = formatSize(IMAGE_SIZE);

  return (
    <View
      style={styles.collectibleContainer}
      {...setTestID(
        isFirst ? CollectionSelectors.firstItem : isLast ? CollectionSelectors.lastItem : CollectionSelectors.item
      )}
    >
      {isDefined(item.lowestAsk) && (
        <View style={styles.listed}>
          <Text style={styles.listedText}>LISTED</Text>
        </View>
      )}

      <View style={styles.collectible}>
        <View style={styles.topContainer}>
          <TouchableOpacity onPress={navigateToCollectibleModal} activeOpacity={0.7}>
            <View style={styles.imageWrap}>
              <CollectibleImage
                chainKind={TempleChainKind.Tezos}
                isFullView
                slug={slug}
                artifactUri={item.artifactUri}
                displayUri={item.displayUri}
                thumbnailUri={item.thumbnailUri}
                size={imageSize}
                isBlurred={item.isAdultContent}
              />
            </View>
          </TouchableOpacity>

          <View style={styles.nameBlock}>
            <Text style={styles.collectibleName} numberOfLines={1}>
              {item.name}
            </Text>

            <TouchableOpacity style={styles.shareButton} onPress={handleShare}>
              <IconV2 name={IconNameV2Enum.Share} />
              <Divider size={formatSize(4)} />
              <Text style={styles.shareButtonText}>Share</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.collectibleDescription} numberOfLines={3}>
            {item.description}
          </Text>

          <View style={styles.infoContainer}>
            <View style={styles.containerRight}>
              <View style={styles.smallContainer}>
                <Text style={styles.text}>Last Price</Text>
                <Text style={styles.value}>{lastPrice}</Text>
              </View>
            </View>
            <View style={styles.containerLeft}>
              <View style={styles.smallContainer}>
                <Text style={styles.text}>Editions</Text>
                <Text style={styles.value}>{item.editions}</Text>
              </View>
            </View>
          </View>
        </View>

        {LIMIT_NFT_FEATURES ? (
          <>
            <Divider size={formatSize(16)} />

            <ButtonLargeSecondary
              title="View in Market"
              onPress={() => navigateToObjktForBuy(collectionContract, item.id)}
            />
          </>
        ) : (
          <View style={styles.buttonContainer}>
            <ButtonLargeSecondary
              title={firstButton.title}
              disabled={firstButton.disabled}
              style={styles.actionButton}
              onPress={firstButton.onPress}
            />

            <ButtonLargePrimary
              title={secondButton.title}
              disabled={secondButton.disabled}
              style={styles.actionButton}
              textStyle={styles.primaryButton}
              onPress={secondButton.onPress}
            />
          </View>
        )}
      </View>
    </View>
  );
});
