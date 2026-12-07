import { createUseStylesMemoized } from 'src/styles/create-use-styles';

export const useEarnOpportunityModalStyles = createUseStylesMemoized(() => ({
  loaderContainer: {
    justifyContent: 'center',
    alignItems: 'center',
    flex: 1
  },
  content: {
    flex: 1
  }
}));
