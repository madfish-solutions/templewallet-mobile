import { activate, fetch, getValue, onConfigUpdate, reset } from '@react-native-firebase/remote-config';

import { DEFAULT_IN_APP_REVIEW_CONFIG } from './in-app-review-config';
import { getInAppReviewConfig, inAppReviewConfigFetchError } from './in-app-review-config-store';
import { forceRefetchInAppReviewConfig, loadInAppReviewConfig } from './load-in-app-review-config';

jest.mock('src/utils/firebase-app.util', () => ({ getFirebaseApp: jest.fn(() => Promise.resolve({})) }));

const mockRemoteValue = (value: string) =>
  jest.mocked(getValue).mockReturnValue({
    asString: () => value,
    asBoolean: () => false,
    asNumber: () => 0,
    getSource: () => 'remote'
  });

describe('loadInAppReviewConfig', () => {
  it('applies configs published after the cached one has been loaded', async () => {
    mockRemoteValue(JSON.stringify({ minSuccessfulOperations: 5 }));
    await loadInAppReviewConfig();
    await loadInAppReviewConfig();

    expect(getInAppReviewConfig().minSuccessfulOperations).toBe(5);
    expect(onConfigUpdate).toHaveBeenCalledTimes(1);

    const observer = jest.mocked(onConfigUpdate).mock.calls[0][1];
    jest.mocked(activate).mockImplementationOnce(async () => {
      mockRemoteValue(JSON.stringify({ minSuccessfulOperations: 1 }));

      return true;
    });
    await observer.next({ getUpdatedKeys: () => new Set(['in_app_review_config']) });

    expect(getInAppReviewConfig()).toEqual({ ...DEFAULT_IN_APP_REVIEW_CONFIG, minSuccessfulOperations: 1 });
    expect(inAppReviewConfigFetchError()).toBeNull();
  });

  it('exposes real-time update errors and keeps the current config', async () => {
    await loadInAppReviewConfig();
    const configBefore = getInAppReviewConfig();
    const observer = jest.mocked(onConfigUpdate).mock.calls[0][1];
    const error = { name: 'FirebaseError', code: 'config_update_stream_error', message: 'API is disabled' };

    observer.error(error);

    expect(inAppReviewConfigFetchError()).toBe(error);
    expect(getInAppReviewConfig()).toBe(configBefore);
  });

  it('drops the SDK cache before a forced refetch and exposes its error', async () => {
    const error = new Error('Forbidden');
    jest.mocked(fetch).mockRejectedValueOnce(error);

    await forceRefetchInAppReviewConfig();

    expect(reset).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(undefined, 0);
    expect(inAppReviewConfigFetchError()).toBe(error);

    mockRemoteValue(JSON.stringify({ minSuccessfulOperations: 7 }));
    await forceRefetchInAppReviewConfig();

    expect(inAppReviewConfigFetchError()).toBeNull();
    expect(getInAppReviewConfig().minSuccessfulOperations).toBe(7);
  });
});
