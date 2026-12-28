import React, { Ref, useEffect, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  KeyboardAvoidingViewProps,
  ScrollView,
  ScrollViewProps,
  StyleProp,
  ViewStyle
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { isAndroid, isIOS } from 'src/config/system';
import { useHeaderHeight } from 'src/hooks/use-header-height.hook';
import { TestIdProps } from 'src/interfaces/test-id.props';
import { conditionalStyle } from 'src/utils/conditional-style';
import { setTestID } from 'src/utils/test-id.utils';

import { useScreenContainerStyles } from './screen-container.styles';

interface Props
  extends TestIdProps,
    Pick<ScrollViewProps, 'onLayout' | 'onScroll' | 'scrollEventThrottle' | 'keyboardDismissMode'> {
  keyboardBehavior?: KeyboardAvoidingViewProps['behavior'];
  keyboardAvoidingEnabled?: boolean;
  scrollViewRefreshControl?: ScrollViewProps['refreshControl'];
  isFullScreenMode?: boolean;
  scrollViewRef?: Ref<ScrollView>;
  style?: StyleProp<ViewStyle>;
  contentContainerStyle?: StyleProp<ViewStyle>;
  scrollEnabled?: boolean;
}

export const ScreenContainer: FCWithChildren<Props> = ({
  keyboardBehavior = isAndroid ? 'height' : 'padding',
  keyboardAvoidingEnabled = true,
  scrollViewRefreshControl,
  isFullScreenMode = false,
  scrollViewRef,
  style,
  contentContainerStyle,
  scrollEnabled = true,
  onLayout,
  onScroll,
  scrollEventThrottle,
  keyboardDismissMode,
  children,
  testID
}) => {
  const [keyboardWasVisible, setKeyboardWasVisible] = useState(Keyboard.isVisible());
  const styles = useScreenContainerStyles();
  const headerHeight = useHeaderHeight();
  const { top: topInset, bottom: bottomInset } = useSafeAreaInsets();
  const keyboardVerticalOffset = headerHeight + (keyboardWasVisible && isAndroid ? -topInset - bottomInset : 0);

  useEffect(() => {
    const showSub = Keyboard.addListener(isIOS ? 'keyboardWillShow' : 'keyboardDidShow', () => {
      setKeyboardWasVisible(true);
    });

    return () => {
      showSub.remove();
    };
  }, []);

  return (
    <KeyboardAvoidingView
      style={[styles.scrollView, style]}
      keyboardVerticalOffset={keyboardVerticalOffset}
      behavior={keyboardBehavior}
      enabled={keyboardAvoidingEnabled}
    >
      <ScrollView
        scrollEnabled={scrollEnabled}
        contentContainerStyle={[
          styles.scrollViewContentContainer,
          conditionalStyle(isFullScreenMode, styles.fullScreenMode),
          contentContainerStyle
        ]}
        keyboardShouldPersistTaps="handled"
        refreshControl={scrollViewRefreshControl}
        ref={scrollViewRef}
        onScroll={onScroll}
        onLayout={onLayout}
        scrollEventThrottle={scrollEventThrottle}
        keyboardDismissMode={keyboardDismissMode}
        {...setTestID(testID)}
      >
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
};
