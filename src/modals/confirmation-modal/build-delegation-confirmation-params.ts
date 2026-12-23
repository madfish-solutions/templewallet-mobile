import { OpKind } from '@taquito/rpc';

import { ConfirmationTypeEnum } from 'src/interfaces/confirm-payload/confirmation-type.enum';
import { EVERSTAKE_BAKER_ADDRESS, HELP_UKRAINE_BAKER_ADDRESS, TEMPLE_BAKER_ADDRESS } from 'src/utils/known-bakers';

import { InternalOperationsConfirmationModalParams } from './confirmation-modal.params';

const knownBakersDelegationTestIds: Partial<StringRecord> = {
  [TEMPLE_BAKER_ADDRESS]: 'TEMPLE_BAKER_DELEGATION',
  [EVERSTAKE_BAKER_ADDRESS]: 'EVERSTAKE_BAKER_DELEGATION',
  [HELP_UKRAINE_BAKER_ADDRESS]: 'HELP_UKRAINE_BAKER_DELEGATION'
};

export const buildDelegationConfirmationParams = (
  source: string,
  delegate: string,
  disclaimerMessage?: string
): InternalOperationsConfirmationModalParams => ({
  type: ConfirmationTypeEnum.InternalOperations,
  opParams: [{ kind: OpKind.DELEGATION, delegate, source }],
  testID: knownBakersDelegationTestIds[delegate],
  disclaimerMessage,
  qualifyingOperation: 'delegate'
});
