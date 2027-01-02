// The native module isn't available under Jest; use the library's mock.
jest.mock('react-native-keyboard-controller', () =>
  require('react-native-keyboard-controller/jest'),
);

// expo-crypto's native randomUUID is unavailable under Jest; return distinct v4-shaped ids.
let mockUuidCounter = 0;
jest.mock('expo-crypto', () => ({
  randomUUID: () => {
    mockUuidCounter += 1;
    return `00000000-0000-4000-8000-${String(mockUuidCounter).padStart(12, '0')}`;
  },
}));

// Native picker/manipulator modules are unavailable under Jest.
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(async () => ({
    status: 'granted',
    granted: true,
    canAskAgain: true,
  })),
  launchCameraAsync: jest.fn(async () => ({ canceled: true, assets: null })),
  launchImageLibraryAsync: jest.fn(async () => ({
    canceled: true,
    assets: null,
  })),
}));

// The native notifications module is unavailable under Jest.
jest.mock('expo-notifications', () => {
  const permission = async () => ({ granted: false, canAskAgain: true });
  return {
    AndroidImportance: { HIGH: 6 },
    addNotificationReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
    clearLastNotificationResponse: jest.fn(),
    dismissAllNotificationsAsync: jest.fn(async () => undefined),
    getExpoPushTokenAsync: jest.fn(async () => ({
      data: 'ExponentPushToken[test]',
    })),
    getPermissionsAsync: jest.fn(permission),
    requestPermissionsAsync: jest.fn(permission),
    setNotificationChannelAsync: jest.fn(async () => null),
    setNotificationHandler: jest.fn(),
    unregisterForNotificationsAsync: jest.fn(async () => undefined),
    useLastNotificationResponse: jest.fn(() => null),
  };
});

// The native location module is unavailable under Jest.
jest.mock('expo-location', () => ({
  Accuracy: { Balanced: 3 },
  requestForegroundPermissionsAsync: jest.fn(async () => ({
    status: 'granted',
    granted: true,
    canAskAgain: true,
  })),
  getCurrentPositionAsync: jest.fn(async () => ({
    coords: { latitude: 0, longitude: 0 },
  })),
}));

// The native network module is unavailable under Jest.
jest.mock('expo-network', () => ({
  NetworkStateType: { NONE: 'NONE', UNKNOWN: 'UNKNOWN', WIFI: 'WIFI' },
  addNetworkStateListener: jest.fn(() => ({ remove: jest.fn() })),
  getNetworkStateAsync: jest.fn(async () => ({ type: 'WIFI' })),
}));

jest.mock('expo-image-manipulator', () => {
  const SaveFormat = { JPEG: 'jpeg', PNG: 'png', WEBP: 'webp' };
  const manipulateAsync = jest.fn(async (uri) => ({
    uri,
    width: 1600,
    height: 1200,
  }));
  const manipulate = jest.fn((uri) => {
    const ctx = {
      resize: jest.fn(() => ctx),
      renderAsync: jest.fn(async () => ({
        saveAsync: jest.fn(async () => ({ uri, width: 1600, height: 1200 })),
      })),
    };
    return ctx;
  });
  return { SaveFormat, manipulateAsync, ImageManipulator: { manipulate } };
});

jest.mock('react-native-image-crop-picker', () => ({
  openCropper: jest.fn(async ({ path }) => ({
    path,
    width: 800,
    height: 600,
  })),
}));

// expo-file-system's native File is unavailable under Jest; this stand-in is
// the Blob-like shape Expo's fetch reads an upload part from.
const mockFileContents = new Map();
jest.mock('expo-file-system', () => ({
  Paths: { document: 'file:///documents' },
  File: class MockFile {
    constructor(...parts) {
      this.uri = parts.join('/');
    }

    get exists() {
      return mockFileContents.has(this.uri);
    }

    async text() {
      return mockFileContents.get(this.uri);
    }

    write(contents) {
      mockFileContents.set(this.uri, contents);
    }

    get name() {
      return this.uri.slice(this.uri.lastIndexOf('/') + 1);
    }

    get type() {
      return 'image/jpeg';
    }

    async bytes() {
      return new Uint8Array([0xff, 0xd8, 0xff]);
    }
  },
}));

// Gesture handler, worklets, and reanimated have no native runtime under
// Jest; use their official mocks.
require('react-native-gesture-handler/jestSetup');
jest.mock('react-native-worklets', () =>
  jest.requireActual('react-native-worklets/src/mock'),
);
jest.mock('react-native-reanimated', () =>
  jest.requireActual('react-native-reanimated/mock'),
);

// The date picker's native view is unavailable under Jest. The stand-in
// exposes its value/minimumDate as props and relays `change` events to
// onChange, so tests can fireEvent(picker, 'change', event, date).
jest.mock('@react-native-community/datetimepicker', () => {
  const React = require('react');
  const { View } = require('react-native');
  const DateTimePicker = ({ value, minimumDate, onChange }) =>
    React.createElement(View, {
      testID: 'date-time-picker',
      value,
      minimumDate,
      onChange,
    });
  return {
    __esModule: true,
    default: DateTimePicker,
    DateTimePickerAndroid: { open: jest.fn(), dismiss: jest.fn() },
  };
});
