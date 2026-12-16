import { useFormik } from 'formik';
import { useCallback, useMemo } from 'react';
import { useDispatch } from 'react-redux';
import { object as objectSchema, boolean as booleanSchema, SchemaOf } from 'yup';

import { LiquidityBakingFarm } from 'src/apis/liquidity-baking/types';
import { AssetAmountInterface } from 'src/components/asset-amount-input/asset-amount-input';
import { DeadEndBoundaryError } from 'src/components/error-boundary';
import { LIMIT_FIN_FEATURES } from 'src/config/system';
import { OnRampOverlayState } from 'src/enums/on-ramp-overlay-state.enum';
import { assetAmountValidation, createAssetAmountWithMaxValidation } from 'src/form/validation/asset-amount';
import { useEarnOpportunityTokens } from 'src/hooks/use-earn-opportunity-tokens';
import { useReadOnlyTezosToolkit } from 'src/hooks/use-read-only-tezos-toolkit.hook';
import { ConfirmationTypeEnum } from 'src/interfaces/confirm-payload/confirmation-type.enum';
import { ModalsEnum } from 'src/navigator/enums/modals.enum';
import { navigateAction } from 'src/store/root-state.actions';
import { setOnRampOverlayStateAction } from 'src/store/settings/settings-actions';
import { useSlippageSelector } from 'src/store/settings/settings-selectors';
import { useAccountAddressForTezos, useCurrentAccountTezosBalance } from 'src/store/wallet/wallet-selectors';
import { showErrorToastByError } from 'src/toast/error-toast.utils';
import { TEZ_TOKEN_METADATA, TEZ_TOKEN_SLUG } from 'src/token/data/tokens-metadata';
import { emptyTezosLikeToken } from 'src/token/interfaces/token.interface';
import { toTokenSlug } from 'src/token/utils/token.utils';
import { AnalyticsEventCategory } from 'src/utils/analytics/analytics-event.enum';
import { useAnalytics } from 'src/utils/analytics/use-analytics.hook';
import { AnalyticsError } from 'src/utils/error-analytics-data.utils';
import { isDefined } from 'src/utils/is-defined';
import { parseTransferParamsToParamsWithKind } from 'src/utils/transfer-params.utils';

import { createLiquidityBakingStakeTransfersParams } from './create-liquidity-baking-stake-transfers-params';

export interface StakeFormValues {
  assetAmount: AssetAmountInterface;
  acceptRisks: boolean;
}

export const useStakeFormik = (earnOpportunity?: LiquidityBakingFarm) => {
  const { stakeTokens } = useEarnOpportunityTokens(earnOpportunity);
  const tezosBalance = useCurrentAccountTezosBalance();
  const tezosAddress = useAccountAddressForTezos();

  if (!tezosAddress) {
    throw new DeadEndBoundaryError();
  }

  const tezos = useReadOnlyTezosToolkit();
  const slippageTolerancePercentage = useSlippageSelector();
  const dispatch = useDispatch();
  const { trackEvent, trackErrorEvent } = useAnalytics();

  const initialValues = useMemo(
    () => ({
      assetAmount: {
        asset: stakeTokens[0] ?? emptyTezosLikeToken,
        amount: undefined
      },
      acceptRisks: false
    }),
    [stakeTokens]
  );

  const validationSchema = useMemo<SchemaOf<StakeFormValues>>(
    () =>
      objectSchema().shape({
        assetAmount: (objectSchema() as SchemaOf<AssetAmountInterface>).when(value => {
          const selectedAsset = value?.asset;
          const isGasToken =
            isDefined(selectedAsset) && toTokenSlug(selectedAsset.address, selectedAsset.id) === TEZ_TOKEN_SLUG;

          if (isGasToken) {
            return assetAmountValidation;
          }

          return createAssetAmountWithMaxValidation(TEZ_TOKEN_METADATA);
        }),
        acceptRisks: booleanSchema().oneOf([true], 'Accept risks before depositing').required()
      }),
    []
  );

  const handleSubmit = useCallback(
    async (values: StakeFormValues) => {
      const { asset, amount } = values.assetAmount;

      if (!isDefined(earnOpportunity) || !isDefined(amount)) {
        return;
      }

      if (!LIMIT_FIN_FEATURES && toTokenSlug(asset.address, asset.id) === TEZ_TOKEN_SLUG && amount.gt(tezosBalance)) {
        dispatch(setOnRampOverlayStateAction(OnRampOverlayState.Continue));

        return;
      }

      trackEvent('STAKE_FORM_SUBMIT', AnalyticsEventCategory.FormSubmit, {
        farmAddress: earnOpportunity.contractAddress,
        token: asset.symbol,
        atomicAmount: amount.toFixed()
      });
      try {
        const transfers = await createLiquidityBakingStakeTransfersParams(
          amount,
          asset,
          tezos,
          tezosAddress,
          slippageTolerancePercentage
        );

        dispatch(
          navigateAction({
            screen: ModalsEnum.Confirmation,
            params: {
              type: ConfirmationTypeEnum.InternalOperations,
              opParams: transfers.flatMap(parseTransferParamsToParamsWithKind),
              testID: 'STAKE_TRANSACTION_SENT'
            }
          })
        );
        trackEvent('STAKE_FORM_SUBMIT_SUCCESS', AnalyticsEventCategory.FormSubmitSuccess);
      } catch (error) {
        showErrorToastByError(error, undefined, true);
        trackEvent('STAKE_FORM_SUBMIT_FAIL', AnalyticsEventCategory.FormSubmitFail);
        const internalError = error instanceof AnalyticsError ? error.error : error;
        const additionalProperties = error instanceof AnalyticsError ? error.additionalProperties : {};
        trackErrorEvent('EarnOpportunityStakeError', internalError, [tezosAddress], {
          stakeFormInput: {
            earnOpportunity,
            amount,
            asset,
            slippageTolerancePercentage
          },
          ...additionalProperties
        });
      }
    },
    [
      earnOpportunity,
      tezosBalance,
      dispatch,
      trackEvent,
      trackErrorEvent,
      tezos,
      tezosAddress,
      slippageTolerancePercentage
    ]
  );

  return useFormik<StakeFormValues>({
    initialValues,
    validationSchema,
    onSubmit: handleSubmit
  });
};
