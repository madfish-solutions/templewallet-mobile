import { LiquidityBakingFarm } from 'src/apis/liquidity-baking/types';

import { createActions } from '../create-actions';

export const loadLiquidityBakingActions = createActions<void, LiquidityBakingFarm>('farms/LOAD_LIQUIDITY_BAKING');

export const loadLiquidityBakingStakeActions = createActions<
  string,
  { accountPkh: string; stake: string | null },
  { accountPkh: string; error: string }
>('farms/LOAD_LIQUIDITY_BAKING_STAKE');
