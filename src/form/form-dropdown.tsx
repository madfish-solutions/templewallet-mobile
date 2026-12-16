import { useField } from 'formik';
import { noop } from 'lodash-es';
import React, { useCallback } from 'react';

import { Dropdown, DropdownProps, DropdownValueProps } from 'src/components/dropdown/dropdown';
import { TestIdProps } from 'src/interfaces/test-id.props';

import { ErrorMessage } from './error-message/error-message';

interface Props<T>
  extends DropdownProps<T>,
    TestIdProps,
    Partial<Pick<DropdownValueProps<T>, 'onValueChange' | 'itemTestIDPropertiesFn'>> {
  name: string;
}

export const FormDropdown = <T extends unknown>({ name, onValueChange = noop, ...dropdownProps }: Props<T>) => {
  const [field, meta, helpers] = useField<T | undefined>(name);

  const handleValueChange = useCallback(
    (value?: T) => {
      helpers.setValue(value);
      onValueChange(value);
    },
    [helpers.setValue, onValueChange]
  );

  return (
    <>
      <Dropdown<T> {...dropdownProps} value={field.value} onValueChange={handleValueChange} />
      <ErrorMessage meta={meta} />
    </>
  );
};
