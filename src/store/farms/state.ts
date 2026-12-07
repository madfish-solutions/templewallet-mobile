import { LiquidityBakingFarm } from 'src/apis/liquidity-baking/types';

import { createEntity } from '../create-entity';
import { LoadableEntityState } from '../types';

export interface FarmsState {
  liquidityBaking: LoadableEntityState<LiquidityBakingFarm | undefined>;
  stakes: Record<string, LoadableEntityState<string | null | undefined> | undefined>;
}

export const farmsInitialState: FarmsState = {
  liquidityBaking: createEntity(undefined),
  stakes: {}
};
