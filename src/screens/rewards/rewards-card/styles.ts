import { StyleSheet } from 'react-native';

import { createUseStylesMemoized } from 'src/styles/create-use-styles';
import { formatSize } from 'src/styles/format-size';
import { iosCardShadow } from 'src/styles/shadows';

export const BORDER_RADIUS = formatSize(8);

export const useRewardsCardStyles = createUseStylesMemoized(({ colors, typography }) => ({
  root: {
    boxShadow: iosCardShadow,
    backgroundColor: colors.cardBG,
    borderRadius: BORDER_RADIUS
  },
  clippedArea: { borderRadius: BORDER_RADIUS, overflow: 'hidden' },
  border: { ...StyleSheet.absoluteFill },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: formatSize(8),
    paddingTop: formatSize(16),
    paddingHorizontal: formatSize(16)
  },
  title: { ...typography.body15Semibold, color: colors.black, lineHeight: formatSize(20), flex: 1 },
  description: {
    ...typography.caption11Regular,
    color: colors.gray1,
    lineHeight: formatSize(13),
    marginTop: formatSize(12),
    marginBottom: formatSize(16),
    paddingHorizontal: formatSize(16)
  },
  introFooter: { alignItems: 'center', paddingVertical: formatSize(12) },
  introFooterText: { ...typography.caption13Semibold, lineHeight: formatSize(18) },
  body: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    height: formatSize(37),
    marginTop: formatSize(12),
    marginBottom: formatSize(16),
    paddingHorizontal: formatSize(16)
  },
  loader: { flex: 1 },
  stat: { flex: 1, gap: formatSize(2) },
  statEnd: { alignItems: 'flex-end' },
  label: { ...typography.caption11Regular, color: colors.gray1, lineHeight: formatSize(13) },
  value: { ...typography.numbersRegular17, color: colors.black, lineHeight: formatSize(22) },
  positiveValue: { color: colors.adding }
}));
