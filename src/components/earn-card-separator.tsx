import React, { FC } from 'react';
import { StyleSheet, View } from 'react-native';

import { layoutScale } from 'src/config/styles';
import { formatSize } from 'src/styles/format-size';

import { HorizontalBorder } from './horizontal-border';

const styles = StyleSheet.create({
  separator: {
    height: formatSize(1),
    justifyContent: 'flex-end',
    marginVertical: formatSize(8)
  }
});

export const EarnCardSeparator: FC = () => (
  <View style={styles.separator}>
    <HorizontalBorder width={0.5 * layoutScale} />
  </View>
);
