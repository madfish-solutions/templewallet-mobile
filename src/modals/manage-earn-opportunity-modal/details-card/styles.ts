import { createUseStylesMemoized } from 'src/styles/create-use-styles';
import { getEarnCardStyle } from 'src/styles/earn-card';
import { formatSize } from 'src/styles/format-size';

export const useDetailsCardStyles = createUseStylesMemoized(({ colors, typography }) => ({
  root: getEarnCardStyle(colors.cardBG),
  title: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  statsRow: {
    flexDirection: 'row'
  },
  statsValue: {
    ...typography.numbersRegular17,
    letterSpacing: formatSize(-0.41),
    color: colors.black
  },
  aprLabel: {
    ...typography.caption13Semibold,
    letterSpacing: formatSize(-0.08),
    color: colors.black
  }
}));
