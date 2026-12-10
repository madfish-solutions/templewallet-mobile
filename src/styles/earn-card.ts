import type { ViewStyle } from 'react-native';

import { formatSize } from './format-size';
import { iosCardShadow } from './shadows';

export const getEarnCardStyle = (backgroundColor: string): ViewStyle => ({
  boxShadow: iosCardShadow,
  backgroundColor,
  borderRadius: formatSize(10),
  padding: formatSize(16)
});
