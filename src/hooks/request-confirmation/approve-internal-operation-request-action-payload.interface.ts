import { ParamsWithKind } from '@taquito/taquito';

import { TezosReadOnlySignerPayload } from 'src/types/tezos-read-only-signer-payload';
import { QualifyingOperation } from 'src/utils/in-app-review/in-app-review.types';

export interface ApproveInternalOperationRequestActionPayloadInterface {
  sender: TezosReadOnlySignerPayload;
  opParams: ParamsWithKind[];
  qualifyingOperation?: QualifyingOperation;
}
