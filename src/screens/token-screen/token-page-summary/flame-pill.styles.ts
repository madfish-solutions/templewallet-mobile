import { createUseStyles } from 'src/styles/create-use-styles';
import { formatSize } from 'src/styles/format-size';

export const useFlamePillStyles = createUseStyles(({ colors }) => ({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: formatSize(8),
    paddingVertical: formatSize(4),
    borderRadius: formatSize(8),
    backgroundColor: colors.gray4,
    gap: formatSize(4)
  },
  darkThemeContainer: {
    backgroundColor: colors.cardBG
  },
  flame: {
    width: formatSize(16),
    height: formatSize(16),
    marginVertical: formatSize(4),
    marginLeft: formatSize(4)
  }
}));
