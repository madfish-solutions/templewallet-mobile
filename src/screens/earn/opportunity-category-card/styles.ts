import { createUseStylesMemoized } from 'src/styles/create-use-styles';
import { getEarnCardStyle } from 'src/styles/earn-card';
import { formatSize } from 'src/styles/format-size';

export const useOpportunityCategoryCardStyles = createUseStylesMemoized(({ colors, typography }) => ({
  root: {
    ...getEarnCardStyle(colors.cardBG),
    marginVertical: formatSize(8),
    marginHorizontal: formatSize(16)
  },
  title: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: formatSize(24)
  },
  titleText: {
    ...typography.body15Semibold,
    flex: 1,
    letterSpacing: formatSize(-0.24),
    color: colors.black,
    includeFontPadding: false,
    lineHeight: formatSize(20)
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    columnGap: formatSize(8)
  },
  description: {
    ...typography.caption13Regular,
    width: formatSize(210),
    flexShrink: 1,
    includeFontPadding: false,
    lineHeight: formatSize(18),
    letterSpacing: formatSize(-0.08),
    color: colors.black
  },
  leftStatsItem: {
    alignItems: 'flex-start'
  },
  rightStatsItem: {
    alignItems: 'flex-end'
  },
  statsItemLabel: {
    ...typography.caption11Regular,
    letterSpacing: formatSize(0.07),
    color: colors.gray1,
    includeFontPadding: false,
    lineHeight: formatSize(13)
  },
  statsItemValue: {
    ...typography.numbersRegular17,
    letterSpacing: formatSize(-0.41),
    color: colors.black,
    includeFontPadding: false,
    lineHeight: formatSize(22)
  }
}));
