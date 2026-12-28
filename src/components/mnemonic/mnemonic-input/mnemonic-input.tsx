import Clipboard from '@react-native-clipboard/clipboard';
import React, { FC, useRef, useState } from 'react';
import { TextInputInstance, View } from 'react-native';

import { emptyFn } from 'src/config/general';
import { autocorrectDisableProps } from 'src/utils/autocorrect-disable.utils';
import { isString } from 'src/utils/is-string';

import { ButtonSmallSecondary } from '../../button/button-small/button-small-secondary/button-small-secondary';
import { StyledTextInput } from '../../styled-text-input/styled-text-input';
import { StyledTextInputStyles } from '../../styled-text-input/styled-text-input.styles';
import { MnemonicProps } from '../mnemonic.props';
import { MnemonicStyles } from '../mnemonic.styles';
import { ProtectedOverlay } from '../protected-overlay/protected-overlay';

import { MnemonicInputSelectors } from './mnemonic-input.selectors';

export const MnemonicInput: FC<MnemonicProps> = ({
  value,
  isError,
  onBlur = emptyFn,
  placeholder = 'e.g. cat, dog, coffee, ocean...',
  onChangeText = emptyFn,
  testID
}) => {
  const inputRef = useRef<TextInputInstance>(null);
  const [isFocused, setIsFocused] = useState(false);

  const isShowOverlay = !isFocused && isString(value);

  const handleBlur = () => {
    setIsFocused(false);
    onBlur();
  };

  const handlePasteButtonPress = async () => {
    inputRef.current?.focus();
    const clipboardText = await Clipboard.getString();
    onChangeText(clipboardText.trim());
  };

  return (
    <View style={MnemonicStyles.container}>
      <StyledTextInput
        {...autocorrectDisableProps}
        ref={inputRef}
        value={value}
        isError={isError}
        multiline={true}
        autoCapitalize="none"
        style={StyledTextInputStyles.mnemonicInput}
        placeholder={placeholder}
        onBlur={handleBlur}
        onFocus={() => setIsFocused(true)}
        onChangeText={onChangeText}
        testID={testID}
      />
      <View style={MnemonicStyles.buttonsContainer}>
        <ButtonSmallSecondary
          title="Paste"
          onPress={handlePasteButtonPress}
          testID={MnemonicInputSelectors.pasteButton}
        />
      </View>
      {isShowOverlay && (
        <ProtectedOverlay testID={MnemonicInputSelectors.protectedOverlay} onPress={() => inputRef.current?.focus()} />
      )}
    </View>
  );
};
