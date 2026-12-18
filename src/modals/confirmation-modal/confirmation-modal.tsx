import { OpKind } from '@taquito/rpc';
import React, { FC, useEffect } from 'react';
import { useDispatch } from 'react-redux';

import { DataPlaceholder } from 'src/components/data-placeholder/data-placeholder';
import { ModalStatusBar } from 'src/components/modal-status-bar/modal-status-bar';
import { ScreenContainer } from 'src/components/screen-container/screen-container';
import { ConfirmationTypeEnum } from 'src/interfaces/confirm-payload/confirmation-type.enum';
import { ModalsEnum } from 'src/navigator/enums/modals.enum';
import { useModalParams } from 'src/navigator/hooks/use-navigation.hook';
import { usePreparedOpParamsSelector } from 'src/store/sapling';
import { cancelSaplingPreparationAction, clearPreparedOpParamsAction } from 'src/store/sapling/sapling-actions';
import { usePageAnalytic } from 'src/utils/analytics/use-analytics.hook';
import { QualifyingOperation } from 'src/utils/in-app-review/in-app-review.types';

import { BridgeDepositConfirmation } from './bridge-confirmation/bridge-deposit-confirmation';
import { BridgeWithdrawConfirmation } from './bridge-confirmation/bridge-withdraw-confirmation';
import { InternalOperationsConfirmation } from './common/internal-operations-confirmation';
import { DAppOperationsConfirmation } from './d-app-operations-confirmation/d-app-operations-confirmation';
import { EvmInternalOperationsConfirmation } from './evm-internal-operations-confirmation';
import { EvmSwapConfirmation } from './evm-swap-confirmation';
import { SaplingOperationsConfirmation } from './sapling-operations-confirmation/sapling-operations-confirmation';
import { WcSessionProposalConfirmation } from './wc-session-proposal-confirmation';
import { WcSessionRequestConfirmation } from './wc-session-request-confirmation';

const resolveInternalQualifyingOperation = (
  isSwap: boolean | undefined,
  kind: string | undefined
): QualifyingOperation => {
  if (isSwap) {
    return 'swap';
  }

  if (kind === OpKind.DELEGATION) {
    return 'delegate';
  }

  return 'send';
};

export const ConfirmationModal: FC = () => (
  <>
    <ModalStatusBar />
    <ConfirmationModalContent />
  </>
);

const ConfirmationModalContent: FC = () => {
  const dispatch = useDispatch();
  const params = useModalParams<ModalsEnum.Confirmation>();
  const preparedOpParams = usePreparedOpParamsSelector();

  useEffect(() => {
    return () => {
      dispatch(cancelSaplingPreparationAction());
      dispatch(clearPreparedOpParamsAction());
    };
  }, [dispatch]);

  usePageAnalytic(ModalsEnum.Confirmation);

  switch (params.type) {
    case ConfirmationTypeEnum.InternalOperations: {
      const { saplingAmount, saplingType } = params;

      if (saplingAmount && saplingType) {
        const opParams = preparedOpParams ?? params.opParams;

        return (
          <SaplingOperationsConfirmation
            variant="send"
            opParams={opParams}
            amount={saplingAmount}
            saplingType={saplingType}
            modalTitle={params.modalTitle}
            testID={params.testID}
            disclaimerMessage={params.disclaimerMessage}
          />
        );
      }

      return (
        <InternalOperationsConfirmation
          opParams={params.opParams}
          isSwap={params.isSwap}
          modalTitle={params.modalTitle}
          testID={params.testID}
          disclaimerMessage={params.disclaimerMessage}
          qualifyingOperation={resolveInternalQualifyingOperation(params.isSwap, params.opParams[0]?.kind)}
        />
      );
    }
    case ConfirmationTypeEnum.DAppOperations:
      return <DAppOperationsConfirmation loading={params.loading} message={params.message} />;
    case ConfirmationTypeEnum.RebalanceOperation:
      return (
        <SaplingOperationsConfirmation
          variant="rebalance"
          opParams={preparedOpParams ?? params.opParams ?? []}
          amount={params.amount}
          direction={params.direction}
        />
      );
    case ConfirmationTypeEnum.BridgeDepositOperation:
      return <BridgeDepositConfirmation amountMutez={params.amountMutez} />;
    case ConfirmationTypeEnum.BridgeWithdrawOperation:
      return (
        <BridgeWithdrawConfirmation
          amountMutez={params.amountMutez}
          receiveMutez={params.receiveMutez}
          feeRate={params.feeRate}
        />
      );
    case ConfirmationTypeEnum.EvmSwap:
      return <EvmSwapConfirmation {...params} />;
    case ConfirmationTypeEnum.EvmInternalOperations:
      return (
        <EvmInternalOperationsConfirmation
          accountId={params.accountId}
          asset={params.asset}
          receiverAddress={params.receiverAddress}
          atomicAmount={params.atomicAmount}
        />
      );
    case ConfirmationTypeEnum.WcSessionProposal:
      return <WcSessionProposalConfirmation proposal={params.proposal} />;
    case ConfirmationTypeEnum.WcSessionRequest:
      return <WcSessionRequestConfirmation request={params.request} />;
    default:
      return (
        <ScreenContainer isFullScreenMode={true}>
          <DataPlaceholder text="This kind of operations isn't supported yet." />
        </ScreenContainer>
      );
  }
};
