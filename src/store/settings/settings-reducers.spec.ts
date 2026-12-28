import { OnRampOverlayState } from 'src/enums/on-ramp-overlay-state.enum';

import { recordQualifyingSuccessAction, resetPermanentInitialSettingsAction } from './settings-actions';
import { settingsReducers } from './settings-reducers';
import { settingsInitialState } from './settings-state';

it('closes a continued on-ramp overlay on a cold start', () => {
  const state = settingsReducers(
    { ...settingsInitialState, onRampOverlayState: OnRampOverlayState.Continue, isShowLoader: true },
    resetPermanentInitialSettingsAction()
  );

  expect(state.onRampOverlayState).toBe(OnRampOverlayState.Closed);
  expect(state.isShowLoader).toBe(false);
});

it('counts a qualifying success and stores the operation', () => {
  const state = settingsReducers(settingsInitialState, recordQualifyingSuccessAction({ operation: 'swap' }));

  expect(state.qualifyingSuccessCount).toBe(1);
  expect(state.pendingReviewOperation).toBe('swap');
});

it('counts a later qualifying success and keeps the latest operation', () => {
  const first = settingsReducers(settingsInitialState, recordQualifyingSuccessAction({ operation: 'send' }));
  const state = settingsReducers(first, recordQualifyingSuccessAction({ operation: 'delegate' }));

  expect(state.qualifyingSuccessCount).toBe(2);
  expect(state.pendingReviewOperation).toBe('delegate');
});
