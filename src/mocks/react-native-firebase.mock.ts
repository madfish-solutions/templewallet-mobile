const mockReactNativeFirebaseMessaging = {
  messaging: jest.fn(() => ({
    getToken: jest.fn(),
    registerDeviceForRemoteMessages: jest.fn(),
    onMessage: jest.fn()
  }))
};

const mockReactNativeFirebaseAppCheck = {
  firebase: {
    appCheck: jest.fn(() => ({
      activate: jest.fn(),
      getToken: jest.fn()
    }))
  }
};

jest.mock(
  'react-native/Libraries/EventEmitter/NativeEventEmitter',
  () =>
    jest.fn().mockImplementation(() => ({
      addListener: jest.fn(),
      removeAllListeners: jest.fn()
    })),
  { virtual: true }
);

jest.mock('@react-native-firebase/messaging', () => mockReactNativeFirebaseMessaging);

jest.mock('@react-native-firebase/app-check', () => mockReactNativeFirebaseAppCheck);
