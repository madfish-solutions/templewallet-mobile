import { createUseStylesMemoized } from 'src/styles/create-use-styles';
import { formatSize } from 'src/styles/format-size';

export const useRewardsStyles = createUseStylesMemoized(() => ({
  content: { paddingTop: formatSize(16) },
  hero: {
    alignSelf: 'center',
    width: formatSize(343),
    maxWidth: '100%',
    height: formatSize(257)
  },
  cards: { gap: formatSize(16) }
}));
