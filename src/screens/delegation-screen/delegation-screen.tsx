import React, { useEffect } from 'react';
import { useDispatch } from 'react-redux';

import { AccountTypeEnum } from 'src/enums/account-type.enum';
import { ModalsEnum } from 'src/navigator/enums/modals.enum';
import { ScreensEnum } from 'src/navigator/enums/screens.enum';
import { useNavigateToModal } from 'src/navigator/hooks/use-navigation.hook';
import { loadBakersListActions } from 'src/store/baking/baking-actions';
import { useSelectedBakerSelector } from 'src/store/baking/baking-selectors';
import { useAccount } from 'src/store/wallet/wallet-selectors';
import { showWatchOnlyAccountToast } from 'src/toast/error-toast.utils';
import { usePageAnalytic } from 'src/utils/analytics/use-analytics.hook';

import { AboutDelegationScreen } from './about-delegation-screen/about-delegation-screen';
import { SelectedBakerScreen } from './selected-baker-screen/selected-baker-screen';

export const DelegationScreen = () => {
  const dispatch = useDispatch();
  const navigateToModal = useNavigateToModal();
  const currentBaker = useSelectedBakerSelector();
  const isWatchOnly = useAccount()?.type === AccountTypeEnum.WATCH_ONLY_DEBUG;

  const handleDelegatePress = isWatchOnly ? showWatchOnlyAccountToast : () => navigateToModal(ModalsEnum.SelectBaker);

  usePageAnalytic(ScreensEnum.Delegation);

  useEffect(() => void dispatch(loadBakersListActions.submit()), []);

  return (
    <>
      {currentBaker ? (
        <SelectedBakerScreen baker={currentBaker} onRedelegatePress={handleDelegatePress} />
      ) : (
        <AboutDelegationScreen onDelegatePress={handleDelegatePress} />
      )}
    </>
  );
};
