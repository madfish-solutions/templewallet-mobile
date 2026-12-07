import { LiquidityBakingFarm } from 'src/apis/liquidity-baking/types';

import { createActions } from '../create-actions';

export const loadLiquidityBakingActions = createActions<string, LiquidityBakingFarm>(
  'farms/LOAD_LIQUIDITY_BAKING_AND_STAKE'
);

export const loadLiquidityBakingStakeActions = createActions<
  { farm: LiquidityBakingFarm; accountPkh: string },
  { accountPkh: string; stake: string | null },
  { accountPkh: string; error: string }
>('farms/LOAD_LIQUIDITY_BAKING_STAKE');
