import { createUseStyles } from 'src/styles/create-use-styles';
import { formatSize } from 'src/styles/format-size';

export const useActivityStyles = createUseStyles(() => ({
  filterContainer: {
    paddingVertical: formatSize(4)
  }
}));
