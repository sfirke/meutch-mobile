import {
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import type { UserSummary } from '../../lib/parse';
import type { RequestSummary } from '../../lib/requests';
import MockFontAwesome6 from '../../test-utils/mockFontAwesome6';
import {
  jsonResponse,
  mockApiFetch,
  mockSession,
  renderWithProviders,
} from '../../test-utils/renderWithProviders';
import { RequestOwnerActions } from '../RequestOwnerActions';

jest.mock('../../session/SessionProvider', () => ({
  useSession: jest.fn(),
}));

const mockPush = jest.fn();

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
}));

jest.mock('@expo/vector-icons/FontAwesome6', () => MockFontAwesome6);

const REQUEST_ID = 'e5555555-5555-4555-8555-555555555555';

const owner: UserSummary = {
  id: 'a1111111-1111-4111-8111-111111111111',
  first_name: 'Ana',
  last_name: 'Example',
  full_name: 'Ana Example',
  profile_image_url: null,
  profile_viewable: false,
};

const OTHER_VIEWER_ID = 'b2222222-2222-4222-8222-222222222222';

function buildRequest(overrides?: Partial<RequestSummary>): RequestSummary {
  return {
    id: REQUEST_ID,
    title: 'Folding ladder',
    description: 'For a weekend of painting.',
    seeking: 'either',
    visibility: 'circles',
    status: 'open',
    expires_at: '2099-01-31T00:00:00+00:00',
    fulfilled_at: null,
    created_at: '2026-11-20T18:30:00+00:00',
    user: owner,
    distance: null,
    ...overrides,
  };
}

const statusBody = (status: string) => ({
  request: { id: REQUEST_ID, status },
});

function renderActions({
  request = buildRequest(),
  viewerId = owner.id,
  routes = {},
  onDeleted = jest.fn(),
}: {
  request?: RequestSummary;
  viewerId?: string;
  routes?: Parameters<typeof mockApiFetch>[0];
  onDeleted?: jest.Mock;
} = {}) {
  const authenticatedApiFetch = mockApiFetch(routes);

  mockSession({ authenticatedApiFetch });
  renderWithProviders(
    <RequestOwnerActions
      onDeleted={onDeleted}
      request={request}
      viewerId={viewerId}
    />,
  );

  return { authenticatedApiFetch, onDeleted };
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('<RequestOwnerActions />', () => {
  test('an open request shows Edit, Mark as found and Delete to its owner', () => {
    renderActions();

    expect(screen.getByRole('button', { name: 'Edit request' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Mark as found' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Delete request' })).toBeTruthy();
  });

  test('is inset like the detail sections, with equal-height buttons', () => {
    renderActions();

    expect(
      StyleSheet.flatten(
        screen.getByTestId('request-owner-actions').props.style,
      ),
    ).toEqual(
      expect.objectContaining({ marginTop: 16, paddingHorizontal: 16 }),
    );

    const heights = ['request-edit', 'request-fulfill', 'request-delete'].map(
      (testID) => {
        const style = StyleSheet.flatten(
          screen.getByTestId(testID).props.style,
        );

        return {
          minHeight: style.minHeight,
          paddingVertical: style.paddingVertical,
        };
      },
    );
    expect(heights[0].minHeight).toBeGreaterThan(0);
    expect(heights[1]).toEqual(heights[0]);
    expect(heights[2]).toEqual(heights[0]);
    expect(
      StyleSheet.flatten(screen.getByTestId('request-delete').props.style).flex,
    ).toBeUndefined();
  });

  test('an expired open request shows the same buttons', () => {
    renderActions({
      request: buildRequest({ expires_at: '2020-01-31T00:00:00+00:00' }),
    });

    expect(screen.getByTestId('request-edit')).toBeTruthy();
    expect(screen.getByTestId('request-fulfill')).toBeTruthy();
    expect(screen.getByTestId('request-delete')).toBeTruthy();
  });

  test('a found request can only be deleted', () => {
    renderActions({
      request: buildRequest({
        status: 'fulfilled',
        fulfilled_at: '2026-11-28T12:00:00+00:00',
      }),
    });

    expect(screen.queryByTestId('request-edit')).toBeNull();
    expect(screen.queryByTestId('request-fulfill')).toBeNull();
    expect(screen.getByTestId('request-delete')).toBeTruthy();
  });

  test('renders nothing for someone else', () => {
    renderActions({ viewerId: OTHER_VIEWER_ID });

    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByTestId('request-owner-actions')).toBeNull();
  });

  test('Edit opens the edit screen', () => {
    renderActions();

    fireEvent.press(screen.getByTestId('request-edit'));
    expect(mockPush).toHaveBeenCalledWith(`/request/${REQUEST_ID}/edit`);
  });

  test('Mark as found asks first, then posts once and shows the notice', async () => {
    const { authenticatedApiFetch } = renderActions({
      routes: {
        [`POST /requests/${REQUEST_ID}/fulfill`]: statusBody('fulfilled'),
      },
    });

    fireEvent.press(screen.getByTestId('request-fulfill'));

    const dialog = screen.getByTestId('confirm-dialog');

    expect(within(dialog).getByText('Mark as found?')).toBeTruthy();
    expect(
      within(dialog).getByText(
        'Your request will show as found and stay up for a week.',
      ),
    ).toBeTruthy();
    expect(authenticatedApiFetch).not.toHaveBeenCalled();
    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));

    expect(await screen.findByTestId('request-found-notice')).toHaveTextContent(
      'Marked as found! It will stay up for a week.',
    );
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
    expect(authenticatedApiFetch).toHaveBeenCalledTimes(1);
    expect(authenticatedApiFetch.mock.calls[0][0]).toBe(
      `/requests/${REQUEST_ID}/fulfill`,
    );
    expect(authenticatedApiFetch.mock.calls[0][1]?.method).toBe('POST');
  });

  test('a fulfill 409 stays in the dialog with the server message', async () => {
    renderActions({
      routes: {
        [`POST /requests/${REQUEST_ID}/fulfill`]: jsonResponse(
          {
            error: {
              code: 'CONFLICT',
              message: 'This request is already marked as found.',
            },
          },
          409,
        ),
      },
    });

    fireEvent.press(screen.getByTestId('request-fulfill'));
    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));

    expect(await screen.findByTestId('confirm-dialog-error')).toHaveTextContent(
      'This request is already marked as found.',
    );
    expect(screen.getByTestId('confirm-dialog')).toBeTruthy();
    expect(screen.queryByTestId('request-found-notice')).toBeNull();
  });

  test('Delete asks first, then calls onDeleted', async () => {
    const { authenticatedApiFetch, onDeleted } = renderActions({
      routes: {
        [`DELETE /requests/${REQUEST_ID}`]: statusBody('deleted'),
      },
    });

    fireEvent.press(screen.getByTestId('request-delete'));

    const dialog = screen.getByTestId('confirm-dialog');

    expect(within(dialog).getByText('Delete this request?')).toBeTruthy();
    expect(within(dialog).getByText("This can't be undone.")).toBeTruthy();
    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));

    await waitFor(() => {
      expect(onDeleted).toHaveBeenCalledTimes(1);
    });
    expect(authenticatedApiFetch.mock.calls[0][0]).toBe(
      `/requests/${REQUEST_ID}`,
    );
    expect(authenticatedApiFetch.mock.calls[0][1]?.method).toBe('DELETE');
  });

  test('a delete 409 stays in the dialog as returned', async () => {
    const { onDeleted } = renderActions({
      routes: {
        [`DELETE /requests/${REQUEST_ID}`]: jsonResponse(
          {
            error: {
              code: 'CONFLICT',
              message: 'This request has already been removed.',
            },
          },
          409,
        ),
      },
    });

    fireEvent.press(screen.getByTestId('request-delete'));
    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));

    expect(await screen.findByTestId('confirm-dialog-error')).toHaveTextContent(
      'This request has already been removed.',
    );
    expect(screen.getByTestId('confirm-dialog')).toBeTruthy();
    expect(onDeleted).not.toHaveBeenCalled();
  });

  test('cancel sends nothing and closes the dialog', async () => {
    const { authenticatedApiFetch } = renderActions();

    fireEvent.press(screen.getByTestId('request-delete'));
    fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));

    await waitFor(() => {
      expect(screen.queryByTestId('confirm-dialog')).not.toBeOnTheScreen();
    });
    expect(authenticatedApiFetch).not.toHaveBeenCalled();
  });

  test('the dialog shows its pending state', async () => {
    let settle: (response: Response) => void = () => {};
    const authenticatedApiFetch = jest.fn(
      () => new Promise<Response>((resolve) => (settle = resolve)),
    );

    mockSession({ authenticatedApiFetch });
    renderWithProviders(
      <RequestOwnerActions
        onDeleted={jest.fn()}
        request={buildRequest()}
        viewerId={owner.id}
      />,
    );

    fireEvent.press(screen.getByTestId('request-fulfill'));
    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));

    expect(
      await screen.findByRole('button', { name: 'Marking...', disabled: true }),
    ).toBeTruthy();

    // A mutation left pending at unmount reschedules its GC timer forever.
    settle(
      jsonResponse({ error: { code: 'CONFLICT', message: 'Done.' } }, 409),
    );
    expect(await screen.findByTestId('confirm-dialog-error')).toBeTruthy();
  });

  test('a double tap on Mark as found posts once', async () => {
    const { authenticatedApiFetch } = renderActions({
      routes: {
        [`POST /requests/${REQUEST_ID}/fulfill`]: statusBody('fulfilled'),
      },
    });

    fireEvent.press(screen.getByTestId('request-fulfill'));
    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));
    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));

    expect(await screen.findByTestId('request-found-notice')).toBeTruthy();
    expect(authenticatedApiFetch).toHaveBeenCalledTimes(1);
  });

  test('a double tap on Delete deletes once', async () => {
    const { authenticatedApiFetch, onDeleted } = renderActions({
      routes: {
        [`DELETE /requests/${REQUEST_ID}`]: statusBody('deleted'),
      },
    });

    fireEvent.press(screen.getByTestId('request-delete'));
    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));
    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));

    await waitFor(() => {
      expect(onDeleted).toHaveBeenCalledTimes(1);
    });
    expect(authenticatedApiFetch).toHaveBeenCalledTimes(1);
  });
});
