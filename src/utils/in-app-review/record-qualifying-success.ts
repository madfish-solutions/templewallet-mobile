import { dispatch } from 'src/store';

import { QualifyingOperation } from './in-app-review.types';
import { buildQualifyingSuccessAction } from './qualifying-success';

export const recordQualifyingSuccess = (operation: QualifyingOperation) => {
  const action = buildQualifyingSuccessAction(operation);

  if (action) {
    dispatch(action);
  }
};
