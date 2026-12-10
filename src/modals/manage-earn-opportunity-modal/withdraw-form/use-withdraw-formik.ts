import { BigNumber } from 'bignumber.js';
import { useFormik } from 'formik';
import { useCallback, useMemo } from 'react';
import { useDispatch } from 'react-redux';
import { number as numberSchema, object as objectSchema, SchemaOf } from 'yup';

import { LiquidityBakingFarm } from 'src/apis/liquidity-baking/types';
import { DeadEndBoundaryError } from 'src/components/error-boundary';
import { makeRequiredErrorMessage } from 'src/form/validation/messages';
import { useEarnOpportunityTokens } from 'src/hooks/use-earn-opportunity-tokens';
import { useReadOnlyTezosToolkit } from 'src/hooks/use-read-only-tezos-toolkit.hook';
import { ConfirmationTypeEnum } from 'src/interfaces/confirm-payload/confirmation-type.enum';
import { ModalsEnum } from 'src/navigator/enums/modals.enum';
import { navigateAction } from 'src/store/root-state.actions';
import { useSlippageSelector } from 'src/store/settings/settings-selectors';
import { useAccountAddressForTezos } from 'src/store/wallet/wallet-selectors';
import { showErrorToastByError } from 'src/toast/error-toast.utils';
import { emptyTezosLikeToken, TokenInterface } from 'src/token/interfaces/token.interface';
import { getTokenSlug } from 'src/token/utils/token.utils';
import { AnalyticsEventCategory } from 'src/utils/analytics/analytics-event.enum';
import { useAnalytics } from 'src/utils/analytics/use-analytics.hook';
import { AnalyticsError } from 'src/utils/error-analytics-data.utils';
import { isDefined } from 'src/utils/is-defined';
import { parseTransferParamsToParamsWithKind } from 'src/utils/transfer-params.utils';

import { MINIMAL_DIVISIBLE_ATOMIC_AMOUNT, PERCENTAGE_OPTIONS } from '../constants';

import { createLiquidityBakingWithdrawTransfersParams } from './create-liquidity-baking-withdraw-transfers-params';

export interface WithdrawTokenOption {
  token: TokenInterface;
  amount?: BigNumber;
}

export interface WithdrawFormValues {
  amountOptionIndex: number;
  tokenOption: WithdrawTokenOption;
}

const validationSchema: SchemaOf<WithdrawFormValues> = objectSchema().shape({
  amountOptionIndex: numberSchema().required(),
  tokenOption: objectSchema().shape({}).required(makeRequiredErrorMessage('Token'))
});

const FIRST_PERCENTAGE_OPTION_INDEX = 0;
const LAST_PERCENTAGE_OPTION_INDEX = PERCENTAGE_OPTIONS.length - 1;

export const useWithdrawFormik = (earnOpportunity?: LiquidityBakingFarm, stake?: string) => {
  const { stakeTokens } = useEarnOpportunityTokens(earnOpportunity);
  const tezosAddress = useAccountAddressForTezos();

  if (!tezosAddress) {
    throw new DeadEndBoundaryError();
  }

  const tezos = useReadOnlyTezosToolkit();
  const dispatch = useDispatch();
  const { trackEvent, trackErrorEvent } = useAnalytics();
  const slippageTolerance = useSlippageSelector();

  const depositAmountAtomic = useMemo(() => new BigNumber(stake ?? 0), [stake]);
  const initialValues = useMemo(
    () => ({
      amountOptionIndex:
        isDefined(earnOpportunity) && depositAmountAtomic.gte(MINIMAL_DIVISIBLE_ATOMIC_AMOUNT)
          ? FIRST_PERCENTAGE_OPTION_INDEX
          : LAST_PERCENTAGE_OPTION_INDEX,
      tokenOption: {
        token: stakeTokens[0] ?? emptyTezosLikeToken
      }
    }),
    [stakeTokens, earnOpportunity, depositAmountAtomic]
  );

  const handleSubmit = useCallback(
    async (values: WithdrawFormValues) => {
      if (!isDefined(earnOpportunity) || !isDefined(stake)) {
        return;
      }

      const { tokenOption, amountOptionIndex } = values;
      const { token } = tokenOption;
      trackEvent('WITHDRAW_FORM_SUBMIT', AnalyticsEventCategory.FormSubmit, {
        farmAddress: earnOpportunity.contractAddress,
        token: token.symbol
      });

      const tokenIndex = stakeTokens.findIndex(farmToken => getTokenSlug(farmToken) === getTokenSlug(token));

      try {
        const transfers = await createLiquidityBakingWithdrawTransfersParams(
          tokenIndex,
          tezos,
          tezosAddress,
          stake,
          slippageTolerance,
          PERCENTAGE_OPTIONS[amountOptionIndex]
        );
        dispatch(
          navigateAction({
            screen: ModalsEnum.Confirmation,
            params: {
              type: ConfirmationTypeEnum.InternalOperations,
              opParams: transfers.flatMap(parseTransferParamsToParamsWithKind),
              testID: 'WITHDRAW_TRANSACTION_SENT'
            }
          })
        );
        trackEvent('WITHDRAW_FORM_SUBMIT_SUCCESS', AnalyticsEventCategory.FormSubmitSuccess);
      } catch (error) {
        showErrorToastByError(error, undefined, true);
        trackEvent('WITHDRAW_FORM_SUBMIT_FAIL', AnalyticsEventCategory.FormSubmitFail);
        const internalError = error instanceof AnalyticsError ? error.error : error;
        const additionalProperties = error instanceof AnalyticsError ? error.additionalProperties : {};
        trackErrorEvent('EarnOpportunityDoWithdrawError', internalError, [tezosAddress], {
          doWithdrawInput: {
            earnOpportunity,
            tokenIndex,
            stake,
            percentage: PERCENTAGE_OPTIONS[amountOptionIndex],
            slippageTolerance
          },
          ...additionalProperties
        });
      }
    },
    [stakeTokens, earnOpportunity, tezos, tezosAddress, stake, dispatch, trackEvent, slippageTolerance, trackErrorEvent]
  );

  return useFormik<WithdrawFormValues>({
    initialValues,
    validationSchema,
    onSubmit: handleSubmit
  });
};
