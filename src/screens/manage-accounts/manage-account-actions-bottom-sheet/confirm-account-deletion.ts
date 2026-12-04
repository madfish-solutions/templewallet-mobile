import { Alert } from 'react-native';

import { AccountTypeEnum } from 'src/enums/account-type.enum.ts';
import { DeletableAccount } from 'src/interfaces/account.interfaces.ts';
import { dispatch } from 'src/store';
import { deleteAccountActions } from 'src/store/wallet/wallet-actions.ts';

const IMPORTED_ACCOUNT_MESSAGE =
  'This account will be removed from your app. Back up your private key before confirming to avoid permanent loss of assets.';
const DERIVED_ACCOUNT_MESSAGE =
  'This account will be removed from your app. Back up your seed phrase before confirming, as it is the only way to recover this account.';

const MESSAGES: Record<DeletableAccount['type'], string> = {
  [AccountTypeEnum.HD]: DERIVED_ACCOUNT_MESSAGE,
  [AccountTypeEnum.IMPORTED_CHAIN]: IMPORTED_ACCOUNT_MESSAGE,
  [AccountTypeEnum.IMPORTED_MULTICHAIN]: IMPORTED_ACCOUNT_MESSAGE
};

export const confirmAccountDeletion = (account: DeletableAccount) =>
  Alert.alert(`Delete ${account.name}?`, MESSAGES[account.type], [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Delete',
      style: 'destructive',
      onPress: () => dispatch(deleteAccountActions.submit(account.id))
    }
  ]);
