import { useNavigation } from '@react-navigation/core';
import { BigNumber } from 'bignumber.js';
import { FormikErrors, FormikProvider, useFormik } from 'formik';
import React, { FC, useCallback, useEffect, useRef } from 'react';
import { Text, View } from 'react-native';

import { AssetNetworkFilter } from 'src/components/asset-network-filter/asset-network-filter';
import { ButtonLargePrimary } from 'src/components/button/button-large/button-large-primary/button-large-primary';
import { ButtonLargeSecondary } from 'src/components/button/button-large/button-large-secondary/button-large-secondary';
import { KnownRecipientInput } from 'src/components/contact-dropdown/known-recipient-input';
import { Divider } from 'src/components/divider/divider';
import { Label } from 'src/components/label/label';
import { ModalStatusBar } from 'src/components/modal-status-bar/modal-status-bar';
import { ScreenContainer } from 'src/components/screen-container/screen-container';
import { LIMIT_FIN_FEATURES } from 'src/config/system';
import { AccountTypeEnum } from 'src/enums/account-type.enum';
import { OnRampOverlayState } from 'src/enums/on-ramp-overlay-state.enum';
import { TempleChainKind } from 'src/enums/temple-chain-kind.enum';
import { FormAddressInput } from 'src/form/form-address-input';
import { FormAssetAmountInput } from 'src/form/form-asset-amount-input/form-asset-amount-input';
import { FormCheckbox } from 'src/form/form-checkbox';
import { FormTextInput } from 'src/form/form-text-input';
import { useOnRampContinueOverlay } from 'src/hooks/use-on-ramp-continue-overlay.hook';
import { ModalButtonsFloatingContainer } from 'src/layouts/modal-buttons-floating-container';
import { ModalsEnum } from 'src/navigator/enums/modals.enum';
import { useModalParams } from 'src/navigator/hooks/use-navigation.hook';
import { OnRampOverlay } from 'src/screens/wallet/on-ramp-overlay/on-ramp-overlay';
import { dispatch } from 'src/store';
import { useSaplingAddressSelector } from 'src/store/sapling';
import { setOnRampOverlayStateAction } from 'src/store/settings/settings-actions';
import {
  useAccount,
  useAccountAddressForEvm,
  useAccountAddressForTezos,
  useCurrentAccountId,
  useCurrentAccountTezosBalance
} from 'src/store/wallet/wallet-selectors';
import { formatSize } from 'src/styles/format-size';
import { showWatchOnlyAccountToast } from 'src/toast/error-toast.utils';
import { TEZ_SHIELDED_ANALYTICS_NAME, TEZ_SHIELDED_TOKEN_SLUG, TEZ_TOKEN_SLUG } from 'src/token/data/tokens-metadata';
import { AnalyticsPageName } from 'src/utils/analytics/analytics-event.enum';
import { usePageAnalytic } from 'src/utils/analytics/use-analytics.hook';
import { isSaplingAddress } from 'src/utils/sapling/address-utils';

import { SendAssetAmount, SendModalFormValues, sendModalValidationSchema } from './form';
import { useEvmMaxAmount } from './hooks/use-evm-max-amount';
import { getInitialSendAsset, useSendAssetSelection } from './hooks/use-send-asset-selection';
import { useSendAssets } from './hooks/use-send-assets';
import { useSendRecipientSelection } from './hooks/use-send-recipient-selection';
import { useSendSubmission } from './hooks/use-send-submission';
import { SendModalSelectors } from './selectors';
import { useSendModalStyles } from './styles';

export const SendModal: FC = () => {
  const {
    token: initialToken,
    receiverPublicKeyHash: initialReceiverAddress = '',
    assetKey: initialAssetKey
  } = useModalParams<ModalsEnum.Send>();
  const styles = useSendModalStyles();
  const { goBack } = useNavigation();

  const assets = useSendAssets();
  const isWatchOnly = useAccount()?.type === AccountTypeEnum.WATCH_ONLY_DEBUG;
  const tezosBalance = useCurrentAccountTezosBalance();
  const tezosAddress = useAccountAddressForTezos();
  const evmAddress = useAccountAddressForEvm();
  const saplingAddress = useSaplingAddressSelector();
  const accountId = useCurrentAccountId();
  const { isOpened: onRampOverlayIsOpened, onClose: onOnRampOverlayClose } = useOnRampContinueOverlay();
  const { isLoading, submit: onSubmit } = useSendSubmission({
    accountId,
    evmAddress,
    tezosAddress,
    tezosBalance
  });

  const inputInitialValue = getInitialSendAsset(assets, initialAssetKey, initialToken);
  const { networkFilter, pickerAssets, setAssetSearch, setNetworkFilter } = useSendAssetSelection(assets);

  const maxAmountRef = useRef<{ assetKey: string; amount?: BigNumber.Value }>({
    assetKey: inputInitialValue.assetKey
  });

  const validateMaxAmount = useCallback((formValues: SendModalFormValues): FormikErrors<SendModalFormValues> => {
    const { asset, amount } = formValues.assetAmount;
    const maxAmount = maxAmountRef.current;

    if (
      asset.assetKey === maxAmount.assetKey &&
      maxAmount.amount !== undefined &&
      amount instanceof BigNumber &&
      amount.isGreaterThan(maxAmount.amount)
    ) {
      return { assetAmount: { amount: 'Insufficient balance' } };
    }

    return {};
  }, []);

  const sendModalInitialValues: SendModalFormValues = {
    assetAmount: {
      asset: inputInitialValue,
      amount: undefined
    },
    recipient: initialReceiverAddress,
    transferBetweenOwnAccounts: false,
    memo: ''
  };

  const formik = useFormik({
    initialValues: sendModalInitialValues,
    validationSchema: sendModalValidationSchema,
    validate: validateMaxAmount,
    validateOnChange: true,
    validateOnBlur: false,
    validateOnMount: false,
    onSubmit
  });

  const { isValid, submitCount, isSubmitting, values, resetForm, setFieldError, setFieldValue, submitForm } = formik;
  const selectedAsset = values.assetAmount.asset;
  const { maxAmount, isEstimating: isEvmMaxAmountEstimating } = useEvmMaxAmount({
    asset: selectedAsset,
    recipient: values.recipient,
    sourceAddress: evmAddress
  });
  maxAmountRef.current = { assetKey: selectedAsset.assetKey, amount: maxAmount };
  const {
    filteredReceiversList,
    firstReceiver,
    handleSearchValueChange,
    isShieldedSend,
    isTransferDisabled,
    receiversList
  } = useSendRecipientSelection({
    asset: selectedAsset,
    evmAddress,
    saplingAddress: saplingAddress ?? undefined,
    tezosAddress
  });

  const handleAssetChange = useCallback(
    (nextValue: SendAssetAmount) => {
      if (nextValue.asset.assetKey === selectedAsset.assetKey) {
        return;
      }

      resetForm({
        values: {
          assetAmount: {
            asset: nextValue.asset,
            amount: undefined
          },
          recipient: '',
          transferBetweenOwnAccounts: false,
          memo: ''
        }
      });

      return false;
    },
    [resetForm, selectedAsset.assetKey]
  );

  const isTezOrShieldedTez =
    selectedAsset.assetSlug === TEZ_TOKEN_SLUG || selectedAsset.assetSlug === TEZ_SHIELDED_TOKEN_SLUG;
  const isRecipientSapling = isSaplingAddress(values.recipient);
  const showMemoField = selectedAsset.chainKind === TempleChainKind.Tezos && isTezOrShieldedTez && isRecipientSapling;

  const handleTransferBetweenOwnAccountsChange = useCallback(
    (isEnabled: boolean) => {
      if (isEnabled && firstReceiver) {
        void setFieldValue('recipient', firstReceiver.address);
        setFieldError('recipient', undefined);
      } else if (!isEnabled) {
        void setFieldValue('recipient', '');
      }
    },
    [firstReceiver, setFieldError, setFieldValue]
  );

  useEffect(() => {
    if (
      selectedAsset.chainKind === TempleChainKind.Tezos &&
      selectedAsset.assetSlug === TEZ_TOKEN_SLUG &&
      selectedAsset.balance === '0' &&
      !LIMIT_FIN_FEATURES
    ) {
      dispatch(setOnRampOverlayStateAction(OnRampOverlayState.Continue));
    }
  }, [selectedAsset.assetKey, selectedAsset.assetSlug, selectedAsset.balance, selectedAsset.chainKind]);

  const sendPageName = isShieldedSend ? AnalyticsPageName.SendShieldedTez : ModalsEnum.Send;
  const sendPageToken = isShieldedSend ? TEZ_SHIELDED_ANALYTICS_NAME : selectedAsset.symbol;
  usePageAnalytic(sendPageName, '', { token: sendPageToken });

  return (
    <FormikProvider value={formik}>
      <ScreenContainer>
        <ModalStatusBar />

        <View>
          <Divider size={formatSize(8)} />
          <FormAssetAmountInput
            maxButton
            maxAmount={maxAmount}
            maxButtonDisabled={isEvmMaxAmountEstimating}
            showErrorInFooter
            name="assetAmount"
            label="Asset"
            assetsList={pickerAssets}
            isSearchable
            dropdownDescription="Select Token"
            searchPlaceholder="Search by name or address"
            dropdownListHeader={
              tezosAddress && evmAddress ? (
                <AssetNetworkFilter value={networkFilter} onChange={setNetworkFilter} />
              ) : undefined
            }
            scrollToSelectedOnOpen={false}
            setSearchValue={setAssetSearch}
            onValueChange={handleAssetChange}
            testID={SendModalSelectors.assetInput}
            tokenTestID={SendModalSelectors.tokenChange}
            maxButtonTestID={SendModalSelectors.maxButton}
            switcherTestID={SendModalSelectors.switcherButton}
          />
          <Divider />

          <Label label="Recipient" description="Address or domain to send funds to" />
          {values.transferBetweenOwnAccounts ? (
            <KnownRecipientInput
              name="recipient"
              list={filteredReceiversList}
              receiversList={receiversList}
              chainKind={selectedAsset.chainKind}
              isShieldedTez={isShieldedSend}
              setSearchValue={handleSearchValueChange}
              testID={SendModalSelectors.sectionDropdown}
            />
          ) : (
            <FormAddressInput
              name="recipient"
              placeholder={selectedAsset.chainKind === TempleChainKind.Tezos ? 'Address or domain' : 'Address'}
              testID={SendModalSelectors.toInput}
              pasteButtonTestID={SendModalSelectors.pasteAddressButton}
              inputStyle={styles.recipientInput}
            />
          )}

          {!isTransferDisabled && (
            <FormCheckbox
              disabled={isRecipientSapling}
              name="transferBetweenOwnAccounts"
              onValueChange={handleTransferBetweenOwnAccountsChange}
              shouldValidate={false}
              size={16}
              testID={SendModalSelectors.transferBetweenMyAccountsCheckBox}
            >
              <Text style={styles.checkboxText}>Transfer between my accounts</Text>
            </FormCheckbox>
          )}

          {showMemoField && (
            <>
              <Divider size={formatSize(8)} />
              <Label label="Memo" description="Optional" />
              <FormTextInput name="memo" placeholder="Max 8 symbols" testID={SendModalSelectors.memoInput} />
            </>
          )}

          <Divider />
        </View>
      </ScreenContainer>
      <ModalButtonsFloatingContainer variant="bordered">
        <ButtonLargeSecondary
          title="Cancel"
          onPress={goBack}
          disabled={isLoading}
          testID={SendModalSelectors.closeButton}
        />
        <ButtonLargePrimary
          title="Confirm"
          onPress={submitForm}
          onDisabledPress={isWatchOnly ? showWatchOnlyAccountToast : undefined}
          isLoading={isLoading}
          disabled={isWatchOnly || (submitCount !== 0 && !isValid) || isSubmitting || isEvmMaxAmountEstimating}
          testID={SendModalSelectors.sendButton}
        />
      </ModalButtonsFloatingContainer>
      <OnRampOverlay isStart={false} onClose={onOnRampOverlayClose} isOpen={onRampOverlayIsOpened} />
    </FormikProvider>
  );
};
