import { useEffect } from 'react';

import { useNavigation } from 'src/navigator/hooks/use-navigation.hook';
import { QualifyingOperation } from 'src/utils/in-app-review/in-app-review.types';
import { recordQualifyingSuccess } from 'src/utils/in-app-review/record-qualifying-success';

const CLOSING_ACTION_TYPES = ['GO_BACK', 'POP'];

export const useQualifyingNavigationClose = (
  operation: Extract<QualifyingOperation, 'nft_page_closed' | 'collection_closed'>
) => {
  const { addListener } = useNavigation();

  useEffect(
    () =>
      addListener('beforeRemove', event => {
        if (CLOSING_ACTION_TYPES.includes(event.data.action.type)) {
          recordQualifyingSuccess(operation);
        }
      }),
    [addListener, operation]
  );
};
