import { BeaconRequestOutputMessage, TezosOperationType } from '@ecadlabs/beacon-sdk';
import { ParamsWithKind } from '@taquito/taquito';
import { of } from 'rxjs';

import { BeaconHandler } from 'src/beacon/beacon-handler';
import { TempleChainKind } from 'src/enums/temple-chain-kind.enum';
import { Account } from 'src/interfaces/account.interfaces';
import { hasSameChainAddress } from 'src/shelter/utils/common.utils';
import { SemiPartialTezosOperation } from 'src/types/semi-partial-tezos-operation';
import { WcHandler } from 'src/walletconnect/wc-handler';

/* eslint-disable @typescript-eslint/no-explicit-any */
export const mapBeaconToTaquitoParams = (op: SemiPartialTezosOperation): ParamsWithKind => {
  const { fee, gas_limit, storage_limit, ...rest } = op;

  const walletParam = {
    ...rest,
    fee: stringToNumber(fee),
    gasLimit: stringToNumber(gas_limit),
    storageLimit: stringToNumber(storage_limit)
  };

  switch (walletParam.kind) {
    case TezosOperationType.ORIGINATION:
      const { script, ...orgRest } = walletParam;
      const { code, storage } = script as any; // Beacon has wrong types for script prop

      return {
        ...orgRest,
        kind: walletParam.kind as any, // Beacon and taquito has different enums for op.kind
        mutez: true, // The balance was already converted from Tez (ꜩ) to Mutez (uꜩ)
        init: storage,
        code
      };

    case TezosOperationType.TRANSACTION:
      const { destination, amount, parameters, ...txRest } = walletParam;

      return {
        ...txRest,
        kind: walletParam.kind as any, // Beacon and taquito has different enums for op.kind
        mutez: true, // The balance was already converted from Tez (ꜩ) to Mutez (uꜩ)
        amount: Number(amount),
        to: destination,
        parameter: parameters
      };

    default:
      return walletParam as any; // Beacon and taquito has different enums for op.kind
  }
};

const stringToNumber = (str?: string) => (Boolean(str) ? Number(str) : undefined);

// pseudo async function as we don't need to wait until Beacon / WalletConnect will remove all connections
// (common async solution does not work without the Internet connection)
export const resetBeacon$ = () => {
  Promise.all([
    BeaconHandler.removeAllPermissions(),
    BeaconHandler.removeAllPeers(),
    WcHandler.disconnectAllSessions(),
    WcHandler.disconnectAllPairings()
  ]);

  return of(0);
};

const IS_BEACON_PAYLOAD_CHECK = /^tezos:\/\/[?]((type=.*&data=.*)|(data=.*&type=.*))/;

export const isBeaconPayload = (link: string) => IS_BEACON_PAYLOAD_CHECK.test(link);

export const isBeaconRequestForMissingAccount = (message: BeaconRequestOutputMessage, accounts: Account[]) =>
  'sourceAddress' in message && !hasSameChainAddress(accounts, TempleChainKind.Tezos, message.sourceAddress);
