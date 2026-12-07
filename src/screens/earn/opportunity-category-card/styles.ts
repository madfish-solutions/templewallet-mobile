import { black } from 'src/config/styles';
import { createUseStylesMemoized } from 'src/styles/create-use-styles';
import { formatSize } from 'src/styles/format-size';
import { generateShadow } from 'src/styles/generate-shadow';
import { iosCardShadow } from 'src/styles/shadows';

export const useOpportunityCategoryCardStyles = createUseStylesMemoized(({ colors, typography }) => ({
  root: {
    borderRadius: formatSize(10),
    backgroundColor: colors.cardBG,
    marginVertical: formatSize(8),
    marginHorizontal: formatSize(16),
    padding: formatSize(16)
  },
  farmingCard: generateShadow(1, black),
  delegationCard: {
    boxShadow: iosCardShadow
  },
  title: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  delegationTitle: {
    minHeight: formatSize(24)
  },
  titleContent: {
    flex: 1
  },
  titleText: {
    ...typography.body15Semibold,
    letterSpacing: formatSize(-0.24),
    color: colors.black
  },
  delegationTitleText: {
    includeFontPadding: false,
    lineHeight: formatSize(20)
  },
  delegationSeparator: {
    height: formatSize(1),
    justifyContent: 'flex-end'
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between'
  },
  delegationFooter: {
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
    color: colors.gray1
  },
  delegationStatsLabel: {
    includeFontPadding: false,
    lineHeight: formatSize(13)
  },
  statsItemValue: {
    ...typography.numbersRegular17,
    letterSpacing: formatSize(-0.41),
    color: colors.black
  },
  delegationStatsValue: {
    includeFontPadding: false,
    lineHeight: formatSize(22)
  }
}));
