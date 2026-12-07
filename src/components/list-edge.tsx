import { FC } from 'react';
import { StyleSheet, View } from 'react-native';

import { isIOS } from 'src/config/system';
import { setTestID } from 'src/utils/test-id.utils';

export const LIST_EDGE_SIZE = isIOS ? 1 : StyleSheet.hairlineWidth;

export const ListEdge: FC<{ testID: string }> = ({ testID }) => (
  <View collapsable={false} style={styles.listEdge} {...setTestID(testID)} />
);

const styles = StyleSheet.create({
  listEdge: {
    height: LIST_EDGE_SIZE,
    width: LIST_EDGE_SIZE
  }
});
