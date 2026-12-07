import { AssetDefinition } from '@temple-wallet/youves-sdk';
import { catchError, from, map, Observable, of } from 'rxjs';

import { fractionToPercentage } from 'src/utils/percentage.utils';

import { INITIAL_APR_VALUE } from './constants';
import { createEngineMemoized } from './utils';

export const getYouvesTokenApr$ = (token: AssetDefinition): Observable<number> => {
  const youves = createEngineMemoized(token);

  return from(youves.getSavingsPoolV3YearlyInterestRate()).pipe(
    map(value => fractionToPercentage(value).toNumber()),
    catchError(() => {
      createEngineMemoized.delete(token);

      return of(INITIAL_APR_VALUE);
    })
  );
};
