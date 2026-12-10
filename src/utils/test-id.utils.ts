import { isAndroid } from '../config/system';
import { TestIdProps } from '../interfaces/test-id.props';

export const setTestID = (testID?: TestIdProps['testID']) => {
  if (testID === undefined) {
    return {};
  }

  return isAndroid ? { accessibilityLabel: testID, testID } : { testID };
};

/** One row is both ends, so its id matches the First and Last selectors. */
export const listPositionTestID = (itemId: string, isFirst?: boolean, isLast?: boolean) => {
  if (isFirst && isLast) return `${itemId}/Only`;
  if (isFirst) return `${itemId}/First`;
  if (isLast) return `${itemId}/Last`;

  return itemId;
};
