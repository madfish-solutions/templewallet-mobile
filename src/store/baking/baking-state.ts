import { BakerInterface } from 'src/apis/baking-bad';

import { createEntity } from '../create-entity';
import { LoadableEntityState } from '../types';

export interface BakingState {
  selectedBaker?: BakerInterface;
  selectedBakerDelegatorAddress?: string;
  bakersList: LoadableEntityState<BakerInterface[]>;
  pendingDelegations: StringRecord<boolean>;
  /** @deprecated */
  bakerRewardsList?: [];
}

export const bakingInitialState: BakingState = {
  bakersList: createEntity([]),
  pendingDelegations: {}
};
