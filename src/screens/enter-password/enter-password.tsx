import { Formik } from 'formik';
import { noop } from 'lodash-es';
import React, { useEffect, useState } from 'react';
import { Dimensions, Keyboard, KeyboardMetrics, Text, View } from 'react-native';
import { useDispatch } from 'react-redux';

import { ABTestGroup } from 'src/apis/temple-wallet';
import { useBiometryAvailability } from 'src/biometry/use-biometry-availability.hook';
import { ButtonLargePrimary } from 'src/components/button/button-large/button-large-primary/button-large-primary';
import { ButtonLink } from 'src/components/button/button-link/button-link';
import { Divider } from 'src/components/divider/divider';
import { Icon } from 'src/components/icon/icon';
import { IconNameEnum } from 'src/components/icon/icon-name.enum';
import { TouchableIcon } from 'src/components/icon/touchable-icon/touchable-icon';
import { InsetSubstitute } from 'src/components/inset-substitute/inset-substitute';
import { Label } from 'src/components/label/label';
import { Quote } from 'src/components/quote/quote';
import { ScreenContainer } from 'src/components/screen-container/screen-container';
import { isIOS } from 'src/config/system';
import { FormPasswordInput } from 'src/form/form-password-input';
import { useAtBootsplash } from 'src/hooks/use-hide-bootsplash';
import { usePasswordLock } from 'src/hooks/use-password-lock.hook';
import { useResetDataHandler } from 'src/hooks/use-reset-data-handler.hook';
import { OverlayEnum } from 'src/navigator/enums/overlay.enum';
import { useAppLock } from 'src/shelter/app-lock/app-lock';
import { getUserTestingGroupNameActions } from 'src/store/ab-testing/ab-testing-actions';
import { useUserTestingGroupNameSelector } from 'src/store/ab-testing/ab-testing-selectors';
import { useBiometricsEnabledSelector } from 'src/store/settings/settings-selectors';
import { formatSize } from 'src/styles/format-size';
import { ToastProvider } from 'src/toast/toast-provider';
import { usePageAnalytic } from 'src/utils/analytics/use-analytics.hook';
import { isDefined } from 'src/utils/is-defined';

import {
  EnterPasswordFormValues,
  enterPasswordInitialValues,
  enterPasswordValidationSchema
} from './enter-password.form';
import { EnterPasswordSelectors } from './enter-password.selectors';
import { useEnterPasswordStyles } from './enter-password.styles';

const getKeyboardOverlap = ({ screenY, height }: KeyboardMetrics) =>
  Math.min(Math.max(Dimensions.get('window').height - screenY, 0), height);

const useIOSKeyboardOverlap = () => {
  const [keyboardOverlap, setKeyboardOverlap] = useState(0);

  useEffect(() => {
    if (!isIOS) {
      return;
    }

    const subscriptions = [
      Keyboard.addListener('keyboardWillShow', ({ endCoordinates }) =>
        setKeyboardOverlap(getKeyboardOverlap(endCoordinates))
      ),
      Keyboard.addListener('keyboardWillHide', () => setKeyboardOverlap(0))
    ];

    return () => subscriptions.forEach(subscription => subscription.remove());
  }, []);

  return keyboardOverlap;
};

export const EnterPassword = () => {
  const styles = useEnterPasswordStyles();
  const groupName = useUserTestingGroupNameSelector();
  const dispatch = useDispatch();

  const atBootsplash = useAtBootsplash();

  const { unlock, unlockWithBiometry, unlockInProgress } = useAppLock();

  const { biometryType } = useBiometryAvailability();
  const { resetInProgress, resetData: handleResetDataButtonPress } = useResetDataHandler();
  const { isDisabled, timeleft } = usePasswordLock();

  const biometricsEnabled = useBiometricsEnabledSelector();
  const keyboardOverlap = useIOSKeyboardOverlap();

  const isBiometryAvailable = isDefined(biometryType) && biometricsEnabled;
  const biometryIconName = biometryType === 'FaceID' ? IconNameEnum.FaceId : IconNameEnum.TouchId;

  const onSubmit = ({ password }: EnterPasswordFormValues) => void (!isDisabled && unlock(password));

  usePageAnalytic(OverlayEnum.EnterPassword);

  useEffect(
    () => void (!atBootsplash && isBiometryAvailable && unlockWithBiometry()),
    [isBiometryAvailable, atBootsplash]
  );

  useEffect(() => {
    if (groupName === ABTestGroup.Unknown) {
      dispatch(getUserTestingGroupNameActions.submit());
    }
  }, [dispatch, groupName]);

  const lockedErrorText = isBiometryAvailable
    ? `Too many attempts. Use biometrics, or wait ${timeleft}`
    : `Too many attempts. Wait ${timeleft}`;

  return (
    <View style={[styles.root, { paddingBottom: keyboardOverlap }]}>
      <ScreenContainer keyboardBehavior="padding" isFullScreenMode={true} keyboardAvoidingEnabled={!isIOS}>
        <View style={styles.imageView}>
          <InsetSubstitute />
          <Icon name={IconNameEnum.TempleLogoWithText} width={formatSize(208)} height={formatSize(64)} />
        </View>
        <Divider />
        <Quote
          quote="The only function of economic forecasting is to make astrology look more respectable."
          author="John Kenneth Galbraith"
        />
        <Divider />
        <View>
          <Formik
            initialValues={enterPasswordInitialValues}
            validationSchema={enterPasswordValidationSchema}
            onSubmit={onSubmit}
          >
            {({ submitForm, isValid }) => (
              <View>
                <Label label="Password" description="A password is used to protect the wallet." />
                <View style={styles.passwordInputSection}>
                  <View style={styles.passwordInputWrapper}>
                    <FormPasswordInput
                      name="password"
                      error={isDisabled ? lockedErrorText : undefined}
                      testID={EnterPasswordSelectors.passwordInput}
                    />
                  </View>
                  {isBiometryAvailable && (
                    <View style={styles.passwordBiometry}>
                      <Divider size={formatSize(16)} />
                      <View>
                        <Divider size={formatSize(4)} />
                        <TouchableIcon
                          name={biometryIconName}
                          size={formatSize(40)}
                          onPress={unlockWithBiometry}
                          testID={EnterPasswordSelectors.unlockWithBiometry}
                        />
                      </View>
                    </View>
                  )}
                </View>

                <Divider size={formatSize(8)} />
                <ButtonLargePrimary
                  title={unlockInProgress ? '' : 'Unlock'}
                  disabled={!isValid || isDisabled}
                  isLoading={unlockInProgress}
                  onPress={unlockInProgress ? noop : submitForm}
                  testID={EnterPasswordSelectors.unlockButton}
                />
                <Divider />
              </View>
            )}
          </Formik>
          <Text style={styles.bottomText}>Having troubles?</Text>
          <Divider size={formatSize(4)} />
          <ButtonLink
            title="Erase Data"
            onPress={resetInProgress ? noop : handleResetDataButtonPress}
            testID={EnterPasswordSelectors.eraseDataButtonLink}
          />
          <InsetSubstitute type="bottom" />
        </View>
      </ScreenContainer>
      <ToastProvider />
    </View>
  );
};
