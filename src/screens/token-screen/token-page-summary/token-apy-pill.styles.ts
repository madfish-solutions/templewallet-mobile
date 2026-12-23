import { StyleSheet } from 'react-native';

import { createUseStyles } from 'src/styles/create-use-styles';
import { formatSize } from 'src/styles/format-size';

export const useTokenApyPillStyles = createUseStyles(({ colors, typography }) => ({
  container: {
    alignSelf: 'flex-start',
    borderWidth: Math.max(formatSize(0.5), StyleSheet.hairlineWidth),
    borderColor: colors.lines
  },
  text: {
    ...typography.numbersMedium11,
    textTransform: 'uppercase',
    color: colors.black
  }
}));
