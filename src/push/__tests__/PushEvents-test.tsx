import { act } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';

import {
  mockSession,
  renderWithProviders,
} from '../../test-utils/renderWithProviders';
import { PushEvents } from '../PushEvents';

jest.mock('../../session/SessionProvider', () => ({ useSession: jest.fn() }));

const mockPush = jest.fn();
const mockRouter = { push: mockPush };
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));

const ID = '0f2f0d1a-6e8b-4f0f-9c2f-1b9d2a3c4d5e';

function notification(data: object) {
  return { request: { content: { data } } };
}

function tap(data: object) {
  jest
    .mocked(Notifications.useLastNotificationResponse)
    .mockReturnValue({ notification: notification(data) } as never);
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(Notifications.useLastNotificationResponse).mockReturnValue(null);
  mockSession();
});

describe('push events', () => {
  test('opens a tapped notification once', () => {
    tap({ type: 'loan', loan_id: ID });
    renderWithProviders(<PushEvents />);

    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith(`/loan/${ID}`);
    expect(Notifications.clearLastNotificationResponse).toHaveBeenCalled();
  });

  test('ignores taps it does not understand, or while signed out', () => {
    tap({ type: 'message', message_id: 'not-an-id' });
    renderWithProviders(<PushEvents />);
    tap({ type: 'message', message_id: ID });
    mockSession({ status: 'signed-out', user: null });
    renderWithProviders(<PushEvents />);

    expect(mockPush).not.toHaveBeenCalled();
  });

  test('refreshes messages and loans when a message arrives', () => {
    const { queryClient } = renderWithProviders(<PushEvents />);
    const invalidate = jest.spyOn(queryClient, 'invalidateQueries');
    const [listener] = jest.mocked(
      Notifications.addNotificationReceivedListener,
    ).mock.calls[0];

    act(() =>
      listener(notification({ type: 'message', message_id: ID }) as never),
    );

    expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual(
      [['messages'], ['loans']],
    );
  });
});
