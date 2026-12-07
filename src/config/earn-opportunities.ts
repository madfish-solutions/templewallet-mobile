import { BigNumber } from 'bignumber.js';

import { EarnOpportunityTypeEnum } from 'src/enums/earn-opportunity-type.enum';

export const earnOpportunitiesTypesToDisplay = [
  EarnOpportunityTypeEnum.STABLESWAP,
  EarnOpportunityTypeEnum.LIQUIDITY_BAKING,
  EarnOpportunityTypeEnum.YOUVES_SAVING
];

export const PERCENTAGE_DECIMALS = 2;

export const DELEGATION_MAX_APR = new BigNumber(6.5);
