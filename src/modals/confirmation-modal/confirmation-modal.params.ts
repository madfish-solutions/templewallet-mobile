import { WalletRequestOutputMessage } from '@ecadlabs/beacon-sdk';
import { WalletKitTypes } from '@reown/walletkit';
import { ParamsWithKind } from '@taquito/taquito';

import { ConfirmationTypeEnum } from 'src/interfaces/confirm-payload/confirmation-type.enum';
import { TestIdProps } from 'src/interfaces/test-id.props';
import { EvmSwapAsset, EvmSwapQuote } from 'src/types/evm-swap';
import { EvmSendAsset } from 'src/types/send-asset';
import { StrictWcSessionRequest } from 'src/types/strict-wc-session-request';
import { QualifyingOperation } from 'src/utils/in-app-review/in-app-review.types';

export type ConfirmationModalParams =
  | EvmSwapConfirmationModalParams
  | InternalOperationsConfirmationModalParams
  | DAppOperationsConfirmationModalParams
  | RebalanceConfirmationModalParams
  | BridgeDepositConfirmationModalParams
  | BridgeWithdrawConfirmationModalParams
  | EvmInternalOperationsConfirmationModalParams
  | WcSessionProposalConfirmationModalParams
  | WcSessionRequestConfirmationModalParams;

interface WcSessionProposalConfirmationModalParams {
  type: ConfirmationTypeEnum.WcSessionProposal;
  proposal: WalletKitTypes.SessionProposal;
}

interface WcSessionRequestConfirmationModalParams {
  type: ConfirmationTypeEnum.WcSessionRequest;
  request: StrictWcSessionRequest;
}
export interface InternalOperationsConfirmationModalParams extends TestIdProps {
  type: ConfirmationTypeEnum.InternalOperations;
  opParams: ParamsWithKind[];
  isSwap?: boolean;
  disclaimerMessage?: string;
  modalTitle?: string;
  saplingAmount?: string;
  saplingType?: 'shield' | 'unshield' | 'transfer';
  qualifyingOperation?: QualifyingOperation;
}

export interface DAppOperationsConfirmationModalParams {
  type: ConfirmationTypeEnum.DAppOperations;
  message: WalletRequestOutputMessage | null;
  loading?: boolean;
}

interface RebalanceConfirmationModalParams {
  type: ConfirmationTypeEnum.RebalanceOperation;
  opParams?: ParamsWithKind[];
  direction: 'shield' | 'unshield';
  amount: string;
}

interface BridgeDepositConfirmationModalParams {
  type: ConfirmationTypeEnum.BridgeDepositOperation;
  amountMutez: string;
}

interface BridgeWithdrawConfirmationModalParams {
  type: ConfirmationTypeEnum.BridgeWithdrawOperation;
  amountMutez: string;
  receiveMutez: string;
  feeRate: string;
}

export interface EvmInternalOperationsConfirmationModalParams {
  type: ConfirmationTypeEnum.EvmInternalOperations;
  accountId: string;
  asset: EvmSendAsset;
  receiverAddress: HexString;
  atomicAmount: string;
}

export interface EvmSwapConfirmationModalParams {
  type: ConfirmationTypeEnum.EvmSwap;
  accountId: string;
  chainId: number;
  quote: EvmSwapQuote;
  input: EvmSwapAsset;
  output: EvmSwapAsset;
}
