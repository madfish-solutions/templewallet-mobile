import { TouchableOpacity } from '@gorhom/bottom-sheet';
import { useNavigation } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import { useCallback, useEffect, useState } from 'react';
import { Image, Text, View } from 'react-native';

import { BottomSheet } from 'src/components/bottom-sheet/bottom-sheet';
import { useBottomSheetController } from 'src/components/bottom-sheet/use-bottom-sheet-controller';
import { IconV2 } from 'src/components/icon-v2';
import { IconNameV2Enum } from 'src/components/icon-v2/icon-name.enum';
import { TouchableWithAnalytics } from 'src/components/touchable-with-analytics';
import { ModalsEnum } from 'src/navigator/enums/modals.enum';
import { ScreensEnum, ScreensParamList } from 'src/navigator/enums/screens.enum';
import { useNavigateToModal } from 'src/navigator/hooks/use-navigation.hook';
import { dispatch } from 'src/store';
import { setCardReadyIntroShownAction } from 'src/store/settings/settings-actions';
import { useIsCardReadyIntroShownSelector } from 'src/store/settings/settings-selectors';
import { formatSize } from 'src/styles/format-size';
import { useColors } from 'src/styles/use-colors';
import { AnalyticsPageName } from 'src/utils/analytics/analytics-event.enum';
import { useAnalytics } from 'src/utils/analytics/use-analytics.hook';

import { TokenScreenSelectors } from '../token-screen.selectors';

import { useCardReadyIntroStyles } from './card-ready-intro.styles';

export const CardReadyIntro = () => {
  const styles = useCardReadyIntroStyles();
  const colors = useColors();
  const navigation = useNavigation<StackNavigationProp<ScreensParamList, ScreensEnum.TokenScreen>>();
  const navigateToModal = useNavigateToModal();
  const controller = useBottomSheetController();
  const { pageEvent } = useAnalytics();
  const isShown = useIsCardReadyIntroShownSelector();
  const [wasShownBefore] = useState(isShown);

  useEffect(() => {
    if (isShown) {
      return;
    }

    return navigation.addListener('transitionEnd', ({ data }) => {
      if (data.closing || !navigation.isFocused()) {
        return;
      }

      controller.open();
      dispatch(setCardReadyIntroShownAction());
      void pageEvent(AnalyticsPageName.CardReadyIntro, '');
    });
  }, [navigation, isShown, controller, pageEvent]);

  const handleOpenCardPress = useCallback(() => {
    controller.close();
    navigateToModal(ModalsEnum.KoloCard);
  }, [controller, navigateToModal]);

  if (wasShownBefore) {
    return null;
  }

  return (
    <BottomSheet
      contentHeight={formatSize(480)}
      controller={controller}
      cancelButtonText="Not now"
      cancelButtonTestID={TokenScreenSelectors.cardReadyIntroNotNowButton}
    >
      <View style={styles.root}>
        <View style={styles.texts}>
          <Text style={styles.title}>Card-Ready</Text>
          <Text style={styles.description}>
            Top up Tezos (XTZ) and pay with Apple Pay or Google Pay on your phone. Crypto converts to fiat as you pay.
          </Text>
        </View>

        <Image source={require('./assets/temple-card.png')} style={styles.cardImage} resizeMode="contain" />

        <TouchableWithAnalytics
          Component={TouchableOpacity}
          style={styles.openCardButton}
          onPress={handleOpenCardPress}
          testID={TokenScreenSelectors.cardReadyIntroOpenCardButton}
        >
          <Text style={styles.openCardButtonText}>Open Temple Card</Text>
          <IconV2 name={IconNameV2Enum.ChevronRight} size={12} color={colors.peach} />
        </TouchableWithAnalytics>

        <Text style={styles.disclaimer}>Temple provides an interface powered by Kolo</Text>
      </View>
    </BottomSheet>
  );
};
