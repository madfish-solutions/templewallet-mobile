import { useCallback } from 'react';
import { Share } from 'react-native';

import { LIMIT_NFT_FEATURES } from 'src/config/system';
import { CollectibleModalSelectors } from 'src/modals/collectible-modal/selectors';
import { showErrorToast } from 'src/toast/error-toast.utils';
import { AnalyticsEventCategory } from 'src/utils/analytics/analytics-event.enum';
import { useAnalytics } from 'src/utils/analytics/use-analytics.hook';
import { copyStringToClipboard } from 'src/utils/clipboard.utils';
import { fromTokenSlug } from 'src/utils/from-token-slug';
import { recordQualifyingSuccess } from 'src/utils/in-app-review/record-qualifying-success';
import { buildCollectibleUniversalLink } from 'src/utils/nft-universal-links';
import { buildObjktTokenThumbnailUrl } from 'src/utils/objkt-cdn';

export const useShareNFT = (slug: string, title?: string, description?: string) => {
  const { trackEvent } = useAnalytics();

  return useCallback(async () => {
    const [address, id] = fromTokenSlug(slug);
    const linkUrl = buildCollectibleUniversalLink(
      slug,
      id ? buildObjktTokenThumbnailUrl(address, id) : undefined,
      title,
      description
    );

    try {
      const result = await Share.share({
        message: `View ${LIMIT_NFT_FEATURES ? 'collectible' : 'NFT'} with Temple Wallet mobile: ${linkUrl}`
      });

      if (result.action === Share.sharedAction) {
        recordQualifyingSuccess('nft_share');
      }

      await trackEvent(CollectibleModalSelectors.shareNFTSuccess, AnalyticsEventCategory.ButtonPress);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      showErrorToast({
        description: message,
        isCopyButtonVisible: true,
        onPress: () => copyStringToClipboard(message)
      });

      await trackEvent(CollectibleModalSelectors.shareNFTFailed, AnalyticsEventCategory.ButtonPress, {
        errorMessage: message
      });
    }
  }, [description, slug, title, trackEvent]);
};
