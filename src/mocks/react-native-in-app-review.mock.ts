jest.mock('react-native-in-app-review', () => ({
  __esModule: true,
  default: {
    isAvailable: jest.fn(() => false),
    RequestInAppReview: jest.fn(() => Promise.resolve(false))
  }
}));

jest.mock('@react-native-firebase/remote-config', () => ({
  getRemoteConfig: jest.fn(),
  setConfigSettings: jest.fn(() => Promise.resolve()),
  setDefaults: jest.fn(() => Promise.resolve()),
  fetchAndActivate: jest.fn(() => Promise.resolve(false)),
  fetch: jest.fn(() => Promise.resolve()),
  reset: jest.fn(() => Promise.resolve()),
  activate: jest.fn(() => Promise.resolve(false)),
  onConfigUpdate: jest.fn(() => jest.fn()),
  getValue: jest.fn(() => ({ asString: () => '' }))
}));
