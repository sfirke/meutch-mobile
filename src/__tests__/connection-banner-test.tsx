import { onlineManager } from '@tanstack/react-query';
import { screen } from '@testing-library/react-native';
import { act, renderRouter } from 'expo-router/testing-library';
import type { PropsWithChildren } from 'react';
import { AccessibilityInfo } from 'react-native';

import { reportReadError, resetReadStatus } from '../query/connection';
import MockFontAwesome6 from '../test-utils/mockFontAwesome6';
import { emptyApiFetch, mockSession } from '../test-utils/renderWithProviders';

jest.mock('expo-splash-screen', () => ({
  hideAsync: jest.fn(() => Promise.resolve()),
  preventAutoHideAsync: jest.fn(() => Promise.resolve(true)),
}));

jest.mock('../session/SessionProvider', () => ({
  SessionProvider: ({ children }: PropsWithChildren) => children,
  useSession: jest.fn(),
}));

jest.mock('@expo/vector-icons/FontAwesome6', () => MockFontAwesome6);

const UUID = 'e5555555-5555-4555-8555-555555555555';
const UNREACHABLE = "Can't reach Meutch. Information may be out of date.";

let announce: jest.SpyInstance;

beforeEach(() => {
  announce = jest
    .spyOn(AccessibilityInfo, 'announceForAccessibility')
    .mockImplementation(() => {});
  announce.mockClear();
});

afterEach(() => {
  act(() => {
    onlineManager.setOnline(true);
    resetReadStatus();
  });
});

test.each([
  '/',
  `/item/${UUID}`,
  `/request/${UUID}`,
  `/loan/${UUID}`,
  `/message/${UUID}`,
  `/circle/${UUID}`,
  '/profile/settings',
  `/user/${UUID}`,
])('shows one banner on %s and announces it once', async (initialUrl) => {
  mockSession({ authenticatedApiFetch: emptyApiFetch() });
  renderRouter('app', { initialUrl });
  await act(async () => {});
  expect(screen.queryByTestId('connection-banner')).toBeNull();

  act(() => reportReadError(new Error('fetch failed')));

  expect(screen.getAllByText(UNREACHABLE)).toHaveLength(1);
  expect(announce.mock.calls).toEqual([[UNREACHABLE]]);

  act(() => resetReadStatus());
  expect(screen.queryByTestId('connection-banner')).toBeNull();
});

test('stays out of the sign-in screen', async () => {
  mockSession({ status: 'signed-out', user: null });
  renderRouter('app');
  await act(async () => {});

  act(() => reportReadError(new Error('fetch failed')));

  expect(screen.getByText('Borrow more, buy less.')).toBeTruthy();
  expect(screen.queryByTestId('connection-banner')).toBeNull();
  expect(announce).not.toHaveBeenCalled();
});
