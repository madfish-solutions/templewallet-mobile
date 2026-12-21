import { RouteProp, useIsFocused, useRoute } from '@react-navigation/native';
import { BigNumber } from 'bignumber.js';
import { noop } from 'lodash-es';
import React, { FC, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollViewInstance, View, ViewInstance } from 'react-native';
import { useDispatch } from 'react-redux';

import { ButtonLargePrimary } from 'src/components/button/button-large/button-large-primary/button-large-primary';
import { Divider } from 'src/components/divider/divider';
import { DeadEndBoundaryError } from 'src/components/error-boundary';
import { ModalStatusBar } from 'src/components/modal-status-bar/modal-status-bar';
import { ScreenContainer } from 'src/components/screen-container/screen-container';
import { TextSegmentControl } from 'src/components/segmented-control/text-segment-control/text-segment-control';
import { APR_REFRESH_INTERVAL } from 'src/config/fixed-times';
import { useBlockLevel } from 'src/hooks/use-block-level.hook';
import { useOnRampContinueOverlay } from 'src/hooks/use-on-ramp-continue-overlay.hook';
import { ModalButtonsFloatingContainer } from 'src/layouts/modal-buttons-floating-container';
import { ModalsEnum, ModalsParamList } from 'src/navigator/enums/modals.enum';
import { OnRampOverlay } from 'src/screens/wallet/on-ramp-overlay/on-ramp-overlay';
import { loadLiquidityBakingActions, loadLiquidityBakingStakeActions } from 'src/store/farms/actions';
import { useLiquidityBakingSelector, useLiquidityBakingStakeSelector } from 'src/store/farms/selectors';
import { useAccountAddressForTezos } from 'src/store/wallet/wallet-selectors';
import { formatSize } from 'src/styles/format-size';
import { usePageAnalytic } from 'src/utils/analytics/use-analytics.hook';
import { hasError } from 'src/utils/has-error';
import { useInterval } from 'src/utils/hooks/use-interval';
import { isDefined } from 'src/utils/is-defined';
import { ZERO } from 'src/utils/number.util';
import { percentageToFraction } from 'src/utils/percentage.utils';
import { mutezToTz } from 'src/utils/tezos.util';

import { PERCENTAGE_OPTIONS } from './constants';
import { ManageEarnOpportunityModalSelectors } from './selectors';
import { StakeForm } from './stake-form';
import { StakeFormValues, useStakeFormik } from './stake-form/use-stake-formik';
import { useEarnOpportunityModalStyles } from './styles';
import { WithdrawForm } from './withdraw-form';
import { useWithdrawFormik } from './withdraw-form/use-withdraw-formik';

const stakeFormFields: Array<keyof StakeFormValues> = ['assetAmount', 'acceptRisks'];
const tabs = ['Deposit', 'Withdraw'];
const tabAnalyticsPropertiesFn = (tabName: string) => ({ tabName });

export const ManageEarnOpportunityModal: FC = () => {
  const route = useRoute<RouteProp<ModalsParamList, ModalsEnum.ManageFarmingPool>>();
  const { id, contractAddress } = route.params;
  const { data: farm, isLoading } = useLiquidityBakingSelector();
  const earnOpportunityItem = farm?.id === id && farm.contractAddress === contractAddress ? farm : undefined;
  const stake = useLiquidityBakingStakeSelector()?.data ?? undefined;
  const tezosAddress = useAccountAddressForTezos();

  if (!tezosAddress) {
    throw new DeadEndBoundaryError();
  }

  const pageIsLoading = isLoading && !isDefined(earnOpportunityItem);

  const { isOpened: onRampOverlayIsOpened, onClose: onOnRampOverlayClose } = useOnRampContinueOverlay();
  const styles = useEarnOpportunityModalStyles();
  const blockLevel = useBlockLevel();
  const isFocused = useIsFocused();
  const dispatch = useDispatch();
  const [tabIndex, setTabIndex] = useState(0);
  const showDeposit = tabIndex === 0;
  const scrollViewRef = useRef<ScrollViewInstance>(null);
  const acceptRisksRef = useRef<ViewInstance>(null);

  const stakeFormik = useStakeFormik(earnOpportunityItem);
  const {
    errors: stakeFormErrors,
    submitForm: submitStakeForm,
    isSubmitting: stakeFormSubmitting,
    getFieldMeta: getStakeFieldMeta,
    values: stakeFormValues,
    resetForm: resetStakeForm
  } = stakeFormik;
  const stakeFormErrorsPresent = Object.keys(stakeFormErrors).length > 0;
  const stakeFormErrorsVisible = stakeFormFields.some(fieldName => hasError(getStakeFieldMeta(fieldName)));
  const withdrawFormik = useWithdrawFormik(earnOpportunityItem, stake);
  const {
    errors: withdrawFormErrors,
    submitForm: submitWithdrawForm,
    values: withdrawFormValues,
    isSubmitting: withdrawFormSubmitting,
    resetForm: resetWithdrawForm
  } = withdrawFormik;
  const withdrawFormErrorsPresent = Object.keys(withdrawFormErrors).length > 0;

  const handleTabChange = useCallback(
    (index: number) => {
      if (index === tabIndex) {
        return;
      }

      resetStakeForm();
      resetWithdrawForm();
      setTabIndex(index);
    },
    [tabIndex, resetStakeForm, resetWithdrawForm]
  );

  useInterval(
    () => {
      if (isFocused) {
        dispatch(loadLiquidityBakingActions.submit());
      }
    },
    APR_REFRESH_INTERVAL,
    [dispatch, isFocused],
    !farm
  );

  useEffect(() => {
    if (isFocused) {
      dispatch(loadLiquidityBakingStakeActions.submit(tezosAddress));
    }
  }, [blockLevel, dispatch, isFocused, tezosAddress]);

  const handleDepositClick = useCallback(() => {
    const nativeScrollRef = scrollViewRef.current?.getNativeScrollRef?.();
    if (
      isDefined(stakeFormErrors.acceptRisks) &&
      !isDefined(stakeFormErrors.assetAmount) &&
      isDefined(acceptRisksRef.current) &&
      isDefined(nativeScrollRef)
    ) {
      acceptRisksRef.current.measureLayout(
        nativeScrollRef,
        (_, y) => scrollViewRef.current?.scrollTo({ y, animated: true }),
        noop
      );
    }

    submitStakeForm();
  }, [submitStakeForm, stakeFormErrors]);

  usePageAnalytic(route.name, undefined, route.params);

  const disabledTabSwitcherIndices = useMemo(() => (isDefined(stake) ? [] : [1]), [stake]);

  const stakeButtonTestIdProperties = useMemo(() => {
    if (stakeFormErrorsPresent) {
      return;
    }

    const { asset, amount: atomicAmount = ZERO } = stakeFormValues.assetAmount;

    return { name: asset.symbol, value: mutezToTz(atomicAmount, asset.decimals ?? 0).toNumber() };
  }, [stakeFormValues, stakeFormErrorsPresent]);

  const withdrawButtonTestIdProperties = useMemo(() => {
    if (withdrawFormErrorsPresent) {
      return;
    }

    const { tokenOption, amountOptionIndex } = withdrawFormValues;
    const percentage = PERCENTAGE_OPTIONS[amountOptionIndex];
    const atomicAmount = new BigNumber(stake ?? 0)
      .times(percentageToFraction(percentage))
      .integerValue(BigNumber.ROUND_DOWN);

    return {
      name: tokenOption.token.symbol,
      value: mutezToTz(atomicAmount, tokenOption.token.decimals ?? 0).toNumber()
    };
  }, [withdrawFormValues, stake, withdrawFormErrorsPresent]);

  return (
    <>
      <ModalStatusBar />
      <ScreenContainer isFullScreenMode scrollViewRef={scrollViewRef}>
        <TextSegmentControl
          disabledIndexes={disabledTabSwitcherIndices}
          selectedIndex={tabIndex}
          values={tabs}
          onChange={handleTabChange}
          optionAnalyticsPropertiesFn={tabAnalyticsPropertiesFn}
          testID={ManageEarnOpportunityModalSelectors.tabSwitch}
        />
        {pageIsLoading && (
          <View style={styles.loaderContainer}>
            <ActivityIndicator size={formatSize(32)} />
          </View>
        )}
        {!pageIsLoading && <Divider size={formatSize(16)} />}
        {!pageIsLoading && isDefined(earnOpportunityItem) && (
          <View style={styles.content}>
            {showDeposit ? (
              <StakeForm
                acceptRisksRef={acceptRisksRef}
                earnOpportunityItem={earnOpportunityItem}
                formik={stakeFormik}
                stake={stake}
              />
            ) : (
              <WithdrawForm earnOpportunityItem={earnOpportunityItem} formik={withdrawFormik} stake={stake} />
            )}
          </View>
        )}
      </ScreenContainer>
      <ModalButtonsFloatingContainer variant="bordered">
        {showDeposit ? (
          <ButtonLargePrimary
            title="Deposit"
            disabled={pageIsLoading || !earnOpportunityItem || stakeFormErrorsVisible || stakeFormSubmitting}
            onPress={handleDepositClick}
            testID={ManageEarnOpportunityModalSelectors.depositButton}
            testIDProperties={stakeButtonTestIdProperties}
          />
        ) : (
          <ButtonLargePrimary
            title="Withdraw & Claim rewards"
            disabled={
              pageIsLoading ||
              !earnOpportunityItem ||
              !isDefined(stake) ||
              withdrawFormErrorsPresent ||
              withdrawFormSubmitting
            }
            onPress={submitWithdrawForm}
            testID={ManageEarnOpportunityModalSelectors.withdrawButton}
            testIDProperties={withdrawButtonTestIdProperties}
          />
        )}
      </ModalButtonsFloatingContainer>
      <OnRampOverlay isStart={false} onClose={onOnRampOverlayClose} isOpen={onRampOverlayIsOpened} />
    </>
  );
};
