import { EMPTY, expand, first, of, Subject, switchMap, tap } from 'rxjs';

import { AccountTypeEnum } from 'src/enums/account-type.enum';
import { Account } from 'src/interfaces/account.interfaces';
import { dispatch } from 'src/store';
import { hideLoaderAction, showLoaderAction } from 'src/store/settings/settings-actions';
import { loadWhitelistAction } from 'src/store/tokens-metadata/tokens-metadata-actions';
import { addAccountAction, setSelectedAccountIdAction } from 'src/store/wallet/wallet-actions';
import { getNewAccountName } from 'src/utils/account.utils';

import { Shelter } from '../shelter';

const MAX_HD_SKIP_ATTEMPTS = 10;

export const createHdAccountSubscription = (createHdAccount$: Subject<unknown>, accounts: Account[]) =>
  createHdAccount$
    .pipe(
      tap(() => dispatch(showLoaderAction())),
      switchMap(() => {
        const name = getNewAccountName(accounts);
        let nextIndex = getNextHdIndex(accounts);
        let attempts = 0;

        return Shelter.createHdAccount$(name, nextIndex, accounts).pipe(
          expand(publicData => {
            if (publicData !== undefined) {
              return EMPTY;
            }

            attempts++;

            if (attempts >= MAX_HD_SKIP_ATTEMPTS) {
              return of(undefined);
            }

            nextIndex++;

            return Shelter.createHdAccount$(name, nextIndex, accounts);
          }),
          first(publicData => publicData !== undefined || attempts >= MAX_HD_SKIP_ATTEMPTS)
        );
      }),
      tap(() => dispatch(hideLoaderAction()))
    )
    .subscribe(publicData => {
      if (publicData !== undefined) {
        dispatch(setSelectedAccountIdAction(publicData.id));
        dispatch(addAccountAction(publicData));
        dispatch(loadWhitelistAction.submit());
      }
    });

const getNextHdIndex = (accounts: Account[]) =>
  accounts.reduce(
    (maxHdIndex, account) => (account.type === AccountTypeEnum.HD ? Math.max(maxHdIndex, account.hdIndex) : maxHdIndex),
    -1
  ) + 1;
