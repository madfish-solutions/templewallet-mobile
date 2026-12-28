import { createUseStyles } from 'src/styles/create-use-styles';
import { formatTextSize } from 'src/styles/format-size';

export const useCardReadyPillStyles = createUseStyles(({ colors, typography }) => ({
  text: {
    ...typography.caption11Semibold,
    letterSpacing: formatTextSize(0.07),
    color: colors.black
  }
}));
