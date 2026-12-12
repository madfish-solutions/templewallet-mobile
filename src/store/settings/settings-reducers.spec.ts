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

it('counts a qualifying success and arms the pending review', () => {
  const state = settingsReducers(
    settingsInitialState,
    recordQualifyingSuccessAction({ operation: 'swap', armPrompt: true })
  );

  expect(state.qualifyingSuccessCount).toBe(1);
  expect(state.pendingReviewOperation).toBe('swap');
});

it('counts a qualifying success without arming a prompt after a session error', () => {
  const armed = settingsReducers(
    settingsInitialState,
    recordQualifyingSuccessAction({ operation: 'send', armPrompt: true })
  );
  const state = settingsReducers(armed, recordQualifyingSuccessAction({ operation: 'delegate', armPrompt: false }));

  expect(state.qualifyingSuccessCount).toBe(2);
  expect(state.pendingReviewOperation).toBeNull();
});
