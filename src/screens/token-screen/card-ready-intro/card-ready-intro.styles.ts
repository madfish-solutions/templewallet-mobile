import { createUseStyles } from 'src/styles/create-use-styles';
import { formatSize, formatTextSize } from 'src/styles/format-size';

export const useCardReadyIntroStyles = createUseStyles(({ colors, typography }) => ({
  root: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: formatSize(24),
    paddingVertical: formatSize(28),
    gap: formatSize(24),
    borderBottomColor: colors.lines,
    borderBottomWidth: formatSize(1),
    backgroundColor: colors.pageBG
  },
  texts: {
    gap: formatSize(8)
  },
  title: {
    ...typography.body20Bold,
    lineHeight: formatTextSize(25),
    letterSpacing: formatTextSize(0.38),
    color: colors.black,
    textAlign: 'center',
    textTransform: 'none'
  },
  description: {
    ...typography.body15Regular,
    lineHeight: formatTextSize(20),
    letterSpacing: formatTextSize(-0.24),
    color: colors.gray1,
    textAlign: 'center'
  },
  cardImage: {
    width: formatSize(311),
    height: formatSize(165)
  },
  openCardButton: {
    flexDirection: 'row',
    alignItems: 'center',
    height: formatSize(24),
    paddingHorizontal: formatSize(4),
    gap: formatSize(4)
  },
  openCardButtonText: {
    ...typography.tagline13Tag,
    lineHeight: formatTextSize(18),
    letterSpacing: formatTextSize(-0.08),
    color: colors.peach
  },
  disclaimer: {
    ...typography.caption11Regular,
    lineHeight: formatTextSize(13),
    letterSpacing: formatTextSize(0.07),
    color: colors.gray1,
    textAlign: 'center'
  }
}));
