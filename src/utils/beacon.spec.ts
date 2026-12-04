import { BeaconMessageType, NetworkType, OperationRequestOutput, PermissionRequestOutput } from '@ecadlabs/beacon-sdk';

import { mockHdAccount, mockNewHdAccount } from 'src/interfaces/account.interface.mock';
import {
  mockOriginationOperation,
  mockOtherTypesOperations,
  mockTransactionOperation
} from 'src/types/semi-partial-tezos-operation.mock';

import { isBeaconRequestForMissingAccount, mapBeaconToTaquitoParams } from './beacon.utils';

describe('mapBeaconToTaquitoParams', () => {
  it('should map origination params correctly', () => {
    expect(mapBeaconToTaquitoParams(mockOriginationOperation)).toMatchSnapshot();
  });

  it('should map transaction params correctly', () => {
    expect(mapBeaconToTaquitoParams(mockTransactionOperation)).toMatchSnapshot();
  });

  it('should map params of other kinds correctly', () => {
    expect(mockOtherTypesOperations.map(mapBeaconToTaquitoParams)).toMatchSnapshot();
  });
});

const mockRequestBase = {
  id: 'request-id',
  senderId: 'dApp',
  network: { type: NetworkType.MAINNET },
  appMetadata: { senderId: 'dApp', name: 'dApp' }
};

const createOperationRequest = (sourceAddress: string): OperationRequestOutput => ({
  ...mockRequestBase,
  type: BeaconMessageType.OperationRequest,
  operationDetails: [],
  sourceAddress
});

const mockPermissionRequest: PermissionRequestOutput = {
  ...mockRequestBase,
  type: BeaconMessageType.PermissionRequest,
  scopes: []
};

describe('isBeaconRequestForMissingAccount', () => {
  it('should flag a request from an account that is no longer in the wallet', () => {
    expect(
      isBeaconRequestForMissingAccount(createOperationRequest(mockNewHdAccount.tezosAddress), [mockHdAccount])
    ).toBe(true);
  });

  it('should pass requests from existing accounts and requests without a source account', () => {
    expect(isBeaconRequestForMissingAccount(createOperationRequest(mockHdAccount.tezosAddress), [mockHdAccount])).toBe(
      false
    );
    expect(isBeaconRequestForMissingAccount(mockPermissionRequest, [mockHdAccount])).toBe(false);
  });
});
