import { StyleProp, Text, TextStyle, ViewStyle } from 'react-native';

import fireAnimation from 'src/assets/animations/fire-animation.json';
import { LottieAnimation } from 'src/components/lottie-animation';
import { TouchableWithAnalytics } from 'src/components/touchable-with-analytics';
import { TestIdProps } from 'src/interfaces/test-id.props';
import { ThemesEnum } from 'src/interfaces/theme.enum';
import { useThemeSelector } from 'src/store/settings/settings-selectors';
import { conditionalStyle } from 'src/utils/conditional-style';

import { useFlamePillStyles } from './flame-pill.styles';

interface Props extends Pick<TestIdProps, 'testID'> {
  label: string;
  onPress: EmptyFn;
  style?: StyleProp<ViewStyle>;
  textStyle: StyleProp<TextStyle>;
}

export const FlamePill = ({ label, onPress, style, textStyle, testID }: Props) => {
  const styles = useFlamePillStyles();
  const theme = useThemeSelector();

  return (
    <TouchableWithAnalytics
      style={[styles.container, conditionalStyle(theme === ThemesEnum.dark, styles.darkThemeContainer), style]}
      onPress={onPress}
      testID={testID}
    >
      <LottieAnimation source={fireAnimation} style={styles.flame} />
      <Text style={textStyle}>{label}</Text>
    </TouchableWithAnalytics>
  );
};
