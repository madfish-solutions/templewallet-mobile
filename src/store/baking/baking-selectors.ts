import { useSelector } from '../selector';

export const useSelectedBakerSelector = () => {
  const selectedBaker = useSelector(state => state.baking.selectedBaker);

  // Checking address, because previously 'Empty baker' with `address: ''` was set in store.
  return selectedBaker?.address ? selectedBaker : null;
};

export const useIsSelectedBakerKnownSelector = (tezosAddress: string) =>
  useSelector(state => state.baking.selectedBakerDelegatorAddress === tezosAddress);

export const useBakersListSelector = () => useSelector(state => state.baking.bakersList.data);

export const useIsDelegationPendingSelector = (tezosAddress: string) =>
  useSelector(state => state.baking.pendingDelegations[tezosAddress] === true);
