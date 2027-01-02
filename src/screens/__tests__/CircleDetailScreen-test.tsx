import {
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { Linking } from 'react-native';

import type { ApiFetch } from '../../lib/api';
import { circleKeys } from '../../lib/queryKeys';
import MockFontAwesome6 from '../../test-utils/mockFontAwesome6';
import {
  getRequestBody,
  jsonResponse,
  mockSession,
  renderWithProviders,
} from '../../test-utils/renderWithProviders';
import { CircleDetailScreen } from '../CircleDetailScreen';

jest.mock('../../session/SessionProvider', () => ({
  useSession: jest.fn(),
}));

const mockRouter = {
  push: jest.fn(),
  back: jest.fn(),
  canGoBack: jest.fn(() => true),
  replace: jest.fn(),
};

jest.mock('expo-router', () => ({
  // Renders the header button so admin tests can press it.
  Stack: {
    Screen: jest.fn(
      ({ options }: { options?: { headerRight?: () => React.ReactNode } }) =>
        options?.headerRight?.() ?? null,
    ),
  },
  useLocalSearchParams: jest.fn(),
  useRouter: () => mockRouter,
}));

jest.mock('@expo/vector-icons/FontAwesome6', () => MockFontAwesome6);

const CIRCLE_ID = 'a1111111-1111-4111-8111-111111111111';
const DETAIL_PATH = `/circles/${CIRCLE_ID}`;
const JOIN_PATH = `${DETAIL_PATH}/join`;
const CANCEL_PATH = `${DETAIL_PATH}/cancel-request`;

function buildMember(index: number, isAdmin = false) {
  return {
    user: {
      id: `b${index}111111-1111-4111-8111-111111111111`,
      first_name: 'Fake',
      last_name: `Member${index}`,
      full_name: `Fake Member${index}`,
      profile_image_url: null,
    },
    joined_at: '2026-02-10T09:00:00+00:00',
    is_admin: isAdmin,
  };
}

const adaMember = {
  user: {
    id: 'c1111111-1111-4111-8111-111111111111',
    first_name: 'Ada',
    last_name: 'Example',
    full_name: 'Ada Example',
    profile_image_url: null,
  },
  joined_at: '2026-01-20T09:00:00+00:00',
  is_admin: true,
};

type CirclePayload = Record<string, unknown>;

function buildCircle(overrides: CirclePayload = {}): CirclePayload {
  return {
    id: CIRCLE_ID,
    name: 'Oak Street Tool Library',
    description: 'Shared tools for the block.',
    circle_type: 'open',
    is_regional: false,
    regional_radius_miles: null,
    created_at: '2026-01-15T09:00:00+00:00',
    image_url: null,
    requires_join_approval: false,
    member_count: 12,
    is_member: false,
    is_admin: false,
    has_pending_join_request: false,
    pending_join_request_count: 0,
    distance: null,
    can_view_members: true,
    is_last_member: false,
    pending_join_request: null,
    members: [],
    members_total: 0,
    members_page: 1,
    members_pages: 1,
    ...overrides,
  };
}

function setParams(id: string | string[] | undefined) {
  jest
    .mocked(useLocalSearchParams)
    .mockReturnValue(id === undefined ? {} : { id });
}

type ApiMock = jest.Mock<Promise<Response>, [string, RequestInit?]>;

function renderScreen(apiFetch: ApiMock, id: string | string[] = CIRCLE_ID) {
  mockSession({ authenticatedApiFetch: apiFetch as unknown as ApiFetch });
  setParams(id);

  return renderWithProviders(<CircleDetailScreen />);
}

/** Answers the detail read, and every write with `writes`. */
function buildApi(
  circle: CirclePayload,
  writes: Record<string, () => Response | Promise<Response>> = {},
): ApiMock {
  return jest.fn(async (path: string, init?: RequestInit) => {
    if (path === DETAIL_PATH && (init?.method ?? 'GET') === 'GET') {
      return jsonResponse({ circle });
    }

    const write = writes[path];

    if (!write) {
      throw new Error(`Unexpected request: ${init?.method ?? 'GET'} ${path}`);
    }

    return write();
  }) as ApiMock;
}

function renderCircle(
  overrides: CirclePayload = {},
  writes: Record<string, () => Response | Promise<Response>> = {},
) {
  const apiFetch = buildApi(buildCircle(overrides), writes);
  const { queryClient } = renderScreen(apiFetch);

  return { apiFetch, queryClient };
}

function writeCalls(apiFetch: ApiMock): [string, RequestInit?][] {
  return apiFetch.mock.calls.filter(
    ([, init]) => (init?.method ?? 'GET') !== 'GET',
  );
}

function lastTitle(): unknown {
  const calls = jest.mocked(Stack.Screen).mock.calls;
  const lastCall = calls[calls.length - 1][0] as {
    options?: { title?: string };
  };

  return lastCall.options?.title;
}

function apiError(code: string, message: string, status: number): Response {
  return jsonResponse({ error: { code, message, details: {} } }, status);
}

/** Answers every request with the same failure. */
function buildFailingApi(response: () => Response): ApiMock {
  return jest.fn(async (_path: string, _init?: RequestInit) => response());
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('<CircleDetailScreen />', () => {
  test('shows the loading state until the circle arrives', async () => {
    renderCircle();

    expect(screen.getByLabelText('Loading circle')).toBeTruthy();
    expect(await screen.findByText('Oak Street Tool Library')).toBeTruthy();
  });

  test('requests the circle by id and renders its header', async () => {
    const { apiFetch } = renderCircle();

    expect(await screen.findByText('Oak Street Tool Library')).toBeTruthy();
    expect(apiFetch.mock.calls[0][0]).toBe(DETAIL_PATH);
    expect(screen.getByText('Shared tools for the block.')).toBeTruthy();
    expect(screen.getByText('12 members')).toBeTruthy();
    expect(screen.getByText('Open')).toBeTruthy();
    expect(lastTitle()).toBe('Oak Street Tool Library');
    expect(writeCalls(apiFetch)).toHaveLength(0);
  });

  test('shows the distance verbatim when the member is geocoded', async () => {
    renderCircle({ distance: '2-5 mi' });

    expect(await screen.findByText('2-5 mi')).toBeTruthy();
  });

  test('omits the distance line when there is no distance', async () => {
    renderCircle();

    expect(await screen.findByText('Oak Street Tool Library')).toBeTruthy();
    expect(screen.queryByText(/\bmi\b/)).toBeNull();
  });

  test('names the radius of a regional circle', async () => {
    renderCircle({ is_regional: true, regional_radius_miles: 10 });

    expect(
      await screen.findByText('Regional circle · 10-mile radius'),
    ).toBeTruthy();
  });

  test('omits the radius when a regional circle has none', async () => {
    renderCircle({ is_regional: true, regional_radius_miles: null });

    expect(await screen.findByText('Regional circle')).toBeTruthy();
  });

  test('lists the first page of members with a count footer', async () => {
    const members = [
      adaMember,
      ...Array.from({ length: 19 }, (_, index) => buildMember(index + 1)),
    ];

    renderCircle({
      can_view_members: true,
      members,
      members_total: 45,
      members_pages: 3,
    });

    expect(await screen.findByText('Ada Example')).toBeTruthy();
    expect(screen.getByText('Fake Member19')).toBeTruthy();
    expect(screen.getByText('Showing 20 of 45 members')).toBeTruthy();
  });

  test('shows more members on tap until the last page', async () => {
    const firstPage = [
      adaMember,
      ...Array.from({ length: 19 }, (_, index) => buildMember(index + 1)),
    ];
    const secondPage = [buildMember(20), buildMember(21)];
    const apiFetch = buildApi(
      buildCircle({ members: firstPage, members_total: 22, members_pages: 2 }),
      {
        [`${DETAIL_PATH}?members_page=2`]: () =>
          jsonResponse({
            circle: buildCircle({
              members: secondPage,
              members_total: 22,
              members_page: 2,
              members_pages: 2,
            }),
          }),
      },
    );

    renderScreen(apiFetch);

    expect(await screen.findByText('Showing 20 of 22 members')).toBeTruthy();
    fireEvent.press(screen.getByTestId('show-more-members'));

    expect(await screen.findByText('Fake Member21')).toBeTruthy();
    expect(screen.getByText('Ada Example')).toBeTruthy();
    expect(screen.queryByText(/Showing/)).toBeNull();
    expect(screen.queryByTestId('show-more-members')).toBeNull();
  });

  test('offers a retry when the next members page fails', async () => {
    let failures = 1;
    const apiFetch = buildApi(
      buildCircle({
        members: [adaMember],
        members_total: 2,
        members_pages: 2,
      }),
      {
        [`${DETAIL_PATH}?members_page=2`]: () => {
          if (failures > 0) {
            failures -= 1;
            return apiError('INTERNAL_ERROR', 'Something broke.', 500);
          }

          return jsonResponse({
            circle: buildCircle({
              members: [buildMember(1)],
              members_total: 2,
              members_page: 2,
              members_pages: 2,
            }),
          });
        },
      },
    );

    renderScreen(apiFetch);

    fireEvent.press(await screen.findByTestId('show-more-members'));
    fireEvent.press(await screen.findByLabelText('Try again'));

    expect(await screen.findByText('Fake Member1')).toBeTruthy();
    expect(screen.getByText('Ada Example')).toBeTruthy();
  });

  test('omits the footer when every member is on screen', async () => {
    renderCircle({ members: [adaMember], members_total: 1 });

    expect(await screen.findByText('Ada Example')).toBeTruthy();
    expect(screen.queryByText(/Showing/)).toBeNull();
  });

  test('hides the member list of a closed circle from a non-member', async () => {
    renderCircle({
      circle_type: 'closed',
      can_view_members: false,
      members: [],
      members_total: 30,
    });

    expect(await screen.findByText("Join to see who's here")).toBeTruthy();
    expect(screen.queryByText('Ada Example')).toBeNull();
  });

  test('refetches when the member pulls to refresh', async () => {
    const { apiFetch } = renderCircle();

    expect(await screen.findByText('Oak Street Tool Library')).toBeTruthy();

    fireEvent(screen.getByTestId('circle-detail-scroll'), 'refresh');

    await waitFor(() => expect(apiFetch).toHaveBeenCalledTimes(2));
  });
});

describe('<CircleDetailScreen /> membership states', () => {
  test('offers an admin the leave button', async () => {
    renderCircle({ is_member: true, is_admin: true });

    expect(await screen.findByText("You're an admin")).toBeTruthy();
    expect(screen.getByTestId('membership-action')).toHaveTextContent(
      'Leave circle',
    );
    expect(screen.queryByText(/meutch\.com/)).toBeNull();
  });

  test('offers a member the leave button', async () => {
    renderCircle({ is_member: true });

    expect(await screen.findByText("You're a member")).toBeTruthy();
    expect(screen.getByTestId('membership-action')).toHaveTextContent(
      'Leave circle',
    );
    expect(screen.queryByText(/meutch\.com/)).toBeNull();
  });

  test('offers to cancel a pending request', async () => {
    renderCircle({ circle_type: 'closed', has_pending_join_request: true });

    expect(await screen.findByText('Request pending')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cancel request' })).toBeTruthy();
  });

  test('offers an immediate join for an open circle', async () => {
    renderCircle();

    expect(
      await screen.findByRole('button', { name: 'Join circle' }),
    ).toBeTruthy();
  });

  test('offers a join request for a closed circle', async () => {
    renderCircle({ circle_type: 'closed', can_view_members: false });

    expect(
      await screen.findByRole('button', { name: 'Request to join' }),
    ).toBeTruthy();
    expect(screen.getByText('Closed circle')).toBeTruthy();
  });
});

describe('<CircleDetailScreen /> secret circles and request links', () => {
  test('shows a secret circle to a non-member without its members', async () => {
    const { apiFetch } = renderCircle({
      circle_type: 'secret',
      requires_join_approval: true,
      can_view_members: false,
      members: [],
      members_total: 8,
      member_count: 8,
    });

    expect(await screen.findByText('Oak Street Tool Library')).toBeTruthy();
    expect(screen.getByText('Secret circle')).toBeTruthy();
    expect(screen.getByText("Join to see who's here")).toBeTruthy();
    expect(screen.queryByText(/Fake Member/)).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Request to join' }),
    ).toBeTruthy();
    // Only the detail read; never the admin-only join-request list.
    expect(apiFetch.mock.calls.map(([path]) => path)).toEqual([DETAIL_PATH]);
  });

  test('a request link opens the message box straight away', async () => {
    const apiFetch = buildApi(
      buildCircle({ circle_type: 'closed', can_view_members: false }),
    );

    mockSession({ authenticatedApiFetch: apiFetch as unknown as ApiFetch });
    jest
      .mocked(useLocalSearchParams)
      .mockReturnValue({ id: CIRCLE_ID, intent: 'request' });
    renderWithProviders(<CircleDetailScreen />);

    expect(await screen.findByLabelText('Message to the admins')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Send request' })).toBeTruthy();
    expect(writeCalls(apiFetch)).toHaveLength(0);
  });

  test('a request link does not open the box for a member', async () => {
    const apiFetch = buildApi(buildCircle({ is_member: true }));

    mockSession({ authenticatedApiFetch: apiFetch as unknown as ApiFetch });
    jest
      .mocked(useLocalSearchParams)
      .mockReturnValue({ id: CIRCLE_ID, intent: 'request' });
    renderWithProviders(<CircleDetailScreen />);

    expect(await screen.findByText("You're a member")).toBeTruthy();
    expect(screen.queryByLabelText('Message to the admins')).toBeNull();
  });
});

describe('<CircleDetailScreen /> joining', () => {
  test('joins an open circle and confirms it', async () => {
    const { apiFetch, queryClient } = renderCircle(
      {},
      {
        [JOIN_PATH]: () =>
          jsonResponse({ membership_status: 'member', join_request: null }),
      },
    );
    const invalidateQueries = jest.spyOn(queryClient, 'invalidateQueries');

    fireEvent.press(await screen.findByRole('button', { name: 'Join circle' }));

    expect(await screen.findByTestId('membership-feedback')).toHaveTextContent(
      "You've joined",
    );

    const writes = writeCalls(apiFetch);

    expect(writes).toHaveLength(1);
    expect(writes[0][0]).toBe(JOIN_PATH);
    expect(writes[0][1]?.method).toBe('POST');
    expect(getRequestBody(writes[0][1])).toEqual({});
    expect(invalidateQueries).toHaveBeenCalledWith({
      queryKey: circleKeys.all,
    });
  });

  test('sends a typed message with a join request', async () => {
    const { apiFetch } = renderCircle(
      { circle_type: 'closed', can_view_members: false },
      {
        [JOIN_PATH]: () =>
          jsonResponse({
            membership_status: 'pending',
            join_request: {
              id: 'd1111111-1111-4111-8111-111111111111',
              message: 'We live next door.',
              status: 'pending',
              created_at: '2026-03-01T09:00:00+00:00',
            },
          }),
      },
    );

    fireEvent.press(
      await screen.findByRole('button', { name: 'Request to join' }),
    );
    fireEvent.changeText(
      screen.getByLabelText('Message to the admins'),
      '  We live next door.  ',
    );
    fireEvent.press(screen.getByRole('button', { name: 'Send request' }));

    expect(await screen.findByTestId('membership-feedback')).toHaveTextContent(
      'Request sent',
    );

    const writes = writeCalls(apiFetch);

    expect(writes).toHaveLength(1);
    expect(writes[0][0]).toBe(JOIN_PATH);
    expect(getRequestBody(writes[0][1])).toEqual({
      message: 'We live next door.',
    });
  });

  test('sends an empty body when the message is left blank', async () => {
    const { apiFetch } = renderCircle(
      { circle_type: 'closed', can_view_members: false },
      {
        [JOIN_PATH]: () =>
          jsonResponse({ membership_status: 'pending', join_request: null }),
      },
    );

    fireEvent.press(
      await screen.findByRole('button', { name: 'Request to join' }),
    );
    fireEvent.press(screen.getByRole('button', { name: 'Send request' }));

    expect(await screen.findByTestId('membership-feedback')).toHaveTextContent(
      'Request sent',
    );
    expect(getRequestBody(writeCalls(apiFetch)[0][1])).toEqual({});
  });

  test('closing the sheet sends nothing', async () => {
    const { apiFetch } = renderCircle({
      circle_type: 'closed',
      can_view_members: false,
    });

    fireEvent.press(
      await screen.findByRole('button', { name: 'Request to join' }),
    );
    fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));

    expect(
      screen.getByRole('button', { name: 'Request to join' }),
    ).toBeTruthy();
    expect(screen.queryByLabelText('Message to the admins')).toBeNull();
    expect(writeCalls(apiFetch)).toHaveLength(0);
  });

  test('cancels a pending request with an empty POST', async () => {
    const { apiFetch } = renderCircle(
      { circle_type: 'closed', has_pending_join_request: true },
      { [CANCEL_PATH]: () => jsonResponse({ canceled: true }) },
    );

    fireEvent.press(
      await screen.findByRole('button', { name: 'Cancel request' }),
    );

    expect(await screen.findByTestId('membership-feedback')).toHaveTextContent(
      'Request cancelled',
    );

    const writes = writeCalls(apiFetch);

    expect(writes).toHaveLength(1);
    expect(writes[0][0]).toBe(CANCEL_PATH);
    expect(writes[0][1]?.method).toBe('POST');
    expect(writes[0][1]?.body).toBeUndefined();
  });

  test('keeps the cancel button after a failed cancel', async () => {
    renderCircle(
      { circle_type: 'closed', has_pending_join_request: true },
      {
        [CANCEL_PATH]: () =>
          apiError(
            'BAD_REQUEST',
            'You have no pending join request for this circle.',
            400,
          ),
      },
    );

    fireEvent.press(
      await screen.findByRole('button', { name: 'Cancel request' }),
    );

    expect(await screen.findByTestId('membership-feedback')).toHaveTextContent(
      'You have no pending join request for this circle.',
    );
    expect(
      screen.getByRole('button', { name: 'Cancel request' }),
    ).toBeEnabled();
  });

  test('disables the join button while the request is in flight', async () => {
    let resolveJoin: (response: Response) => void = () => undefined;

    renderCircle(
      {},
      {
        [JOIN_PATH]: () =>
          new Promise<Response>((resolve) => {
            resolveJoin = resolve;
          }),
      },
    );

    fireEvent.press(await screen.findByRole('button', { name: 'Join circle' }));

    const button = await screen.findByRole('button', { name: 'Joining...' });

    expect(button).toBeDisabled();

    // Settle the request so nothing is left pending after the test.
    resolveJoin(
      jsonResponse({ membership_status: 'member', join_request: null }),
    );

    expect(await screen.findByText("You've joined")).toBeTruthy();
  });

  test('shows the backend message when the member already joined', async () => {
    renderCircle(
      {},
      {
        [JOIN_PATH]: () =>
          apiError(
            'BAD_REQUEST',
            'You are already a member of this circle.',
            400,
          ),
      },
    );

    fireEvent.press(await screen.findByRole('button', { name: 'Join circle' }));

    expect(await screen.findByTestId('membership-feedback')).toHaveTextContent(
      'You are already a member of this circle.',
    );
    expect(screen.getByRole('button', { name: 'Join circle' })).toBeEnabled();
  });

  test('shows maintenance copy when writes are disabled', async () => {
    renderCircle(
      {},
      {
        [JOIN_PATH]: () =>
          apiError('API_READ_ONLY', 'Writes are disabled.', 503),
      },
    );

    fireEvent.press(await screen.findByRole('button', { name: 'Join circle' }));

    expect(await screen.findByTestId('membership-feedback')).toHaveTextContent(
      "We're doing some maintenance. Please try again soon.",
    );
    expect(screen.getByRole('button', { name: 'Join circle' })).toBeEnabled();
  });
});

describe('<CircleDetailScreen /> errors', () => {
  test('explains a 404 as a mistyped ID or old link, without a retry', async () => {
    const apiFetch = buildFailingApi(() =>
      apiError('NOT_FOUND', 'Circle not found.', 404),
    );

    renderScreen(apiFetch);

    expect(await screen.findByText("This circle isn't available")).toBeTruthy();
    expect(
      screen.getByText(/^Check the circle ID and try again\./),
    ).toBeTruthy();
    expect(screen.queryByLabelText('Try again')).toBeNull();
    expect(lastTitle()).toBe('Circle');
  });

  test('offers a retry when the device is offline', async () => {
    const apiFetch = jest
      .fn()
      .mockRejectedValueOnce(new TypeError('Network request failed'))
      .mockResolvedValueOnce(
        jsonResponse({ circle: buildCircle() }),
      ) as ApiMock;

    renderScreen(apiFetch);

    expect(await screen.findByText('You appear to be offline')).toBeTruthy();

    fireEvent.press(screen.getByLabelText('Try again'));

    expect(await screen.findByText('Oak Street Tool Library')).toBeTruthy();
  });

  test('shows rate-limit copy for a 429 response', async () => {
    const apiFetch = buildFailingApi(() =>
      apiError('RATE_LIMIT_EXCEEDED', 'Too many requests.', 429),
    );

    renderScreen(apiFetch);

    expect(await screen.findByText('Slow down')).toBeTruthy();
  });
});

describe('<CircleDetailScreen /> route params', () => {
  test('rejects an id that is not a uuid without a request', async () => {
    const apiFetch = jest.fn() as ApiMock;

    renderScreen(apiFetch, 'not-a-uuid');

    expect(await screen.findByText("This circle isn't available")).toBeTruthy();
    expect(apiFetch).not.toHaveBeenCalled();
    expect(lastTitle()).toBe('Circle');
  });

  test('uses the first value when the id arrives repeated', async () => {
    const apiFetch = buildApi(buildCircle());

    renderScreen(apiFetch, [CIRCLE_ID, 'second']);

    expect(await screen.findByText('Oak Street Tool Library')).toBeTruthy();
    expect(apiFetch.mock.calls[0][0]).toBe(DETAIL_PATH);
  });
});

describe('<CircleDetailScreen /> description links', () => {
  test('opens a url in the text in the browser', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);

    renderCircle({ description: 'Rules at https://example.org/path' });

    fireEvent.press(
      await screen.findByRole('link', { name: 'https://example.org/path' }),
    );

    expect(openURL).toHaveBeenCalledWith('https://example.org/path');
  });
});

describe('<CircleDetailScreen /> admin header', () => {
  test('shows an admin the edit button', async () => {
    renderCircle({ is_member: true, is_admin: true });

    fireEvent.press(await screen.findByTestId('edit-circle'));

    expect(mockRouter.push).toHaveBeenCalledWith(`/circle/${CIRCLE_ID}/edit`);
  });

  test.each([
    ['open', true],
    ['secret', false],
  ])('sharing a %s circle is offered: %s', async (circleType, isOffered) => {
    renderCircle({ is_member: true, circle_type: circleType });

    expect(await screen.findByText("You're a member")).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Share' }) !== null).toBe(
      isOffered,
    );
  });

  test('hides the edit button from a member', async () => {
    renderCircle({ is_member: true });

    expect(await screen.findByText("You're a member")).toBeTruthy();
    expect(screen.queryByTestId('edit-circle')).toBeNull();
  });
});

describe('<CircleDetailScreen /> leaving', () => {
  const LEAVE_PATH = `${DETAIL_PATH}/leave`;

  async function openLeave() {
    fireEvent.press(await screen.findByTestId('membership-action'));

    return screen.findByTestId('confirm-dialog');
  }

  test.each([
    [
      'a member',
      { is_member: true },
      'Leave this circle?',
      "You'll stop seeing items shared only with this circle.",
      'Leave',
    ],
    [
      'an admin',
      { is_member: true, is_admin: true },
      'Leave this circle?',
      'the longest-standing member becomes one',
      'Leave',
    ],
    [
      'the last member',
      { is_member: true, is_admin: true, is_last_member: true },
      'Leave and delete this circle?',
      'leaving deletes the circle',
      'Leave and delete',
    ],
  ])(
    'explains leaving to %s',
    async (_label, overrides, title, message, confirm) => {
      const { apiFetch } = renderCircle(overrides);
      const dialog = await openLeave();

      expect(dialog).toHaveTextContent(title, { exact: false });
      expect(dialog).toHaveTextContent(message, { exact: false });
      expect(screen.getByTestId('confirm-dialog-confirm')).toHaveTextContent(
        confirm,
      );
      expect(writeCalls(apiFetch)).toHaveLength(0);
    },
  );

  test('leaves and goes back', async () => {
    const { apiFetch } = renderCircle(
      { is_member: true },
      { [LEAVE_PATH]: () => jsonResponse({ circle_deleted: false }) },
    );

    await openLeave();
    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));

    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect(mockRouter.replace).not.toHaveBeenCalled();
    expect(writeCalls(apiFetch)).toEqual([[LEAVE_PATH, { method: 'POST' }]]);
  });

  test('replaces with the circles list when there is nothing to go back to', async () => {
    mockRouter.canGoBack.mockReturnValueOnce(false);
    renderCircle(
      { is_member: true, is_last_member: true },
      { [LEAVE_PATH]: () => jsonResponse({ circle_deleted: true }) },
    );

    await openLeave();
    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));

    await waitFor(() =>
      expect(mockRouter.replace).toHaveBeenCalledWith('/circles'),
    );
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  test('shows a server error in the dialog and stays', async () => {
    renderCircle(
      { is_member: true },
      {
        [LEAVE_PATH]: () =>
          apiError('FORBIDDEN', 'You cannot leave this circle.', 403),
      },
    );

    await openLeave();
    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));

    expect(await screen.findByTestId('confirm-dialog-error')).toHaveTextContent(
      'You cannot leave this circle.',
    );
    expect(mockRouter.back).not.toHaveBeenCalled();
  });
});

describe('<CircleDetailScreen /> join requests', () => {
  const REQUESTS_PATH = `${DETAIL_PATH}/join-requests`;
  const REQUEST_ID = 'd1111111-1111-4111-8111-111111111111';
  const OTHER_REQUEST_ID = 'd2222222-2222-4222-8222-222222222222';

  function requestsPage() {
    return {
      join_requests: [
        {
          id: REQUEST_ID,
          message: 'I live on Oak Street.',
          status: 'pending',
          created_at: '2026-03-01T09:00:00+00:00',
          user: { ...buildMember(1).user, profile_viewable: false },
        },
        {
          id: OTHER_REQUEST_ID,
          message: null,
          status: 'pending',
          created_at: '2026-03-02T09:00:00+00:00',
          user: { ...buildMember(2).user, profile_viewable: false },
        },
      ],
      pagination: {
        page: 1,
        per_page: 20,
        total: 2,
        pages: 1,
        has_next: false,
        has_prev: false,
      },
    };
  }

  const adminWithRequests = {
    is_member: true,
    is_admin: true,
    circle_type: 'closed',
    pending_join_request_count: 2,
  };

  function requestCalls(apiFetch: ApiMock) {
    return apiFetch.mock.calls.filter(([path]) => path === REQUESTS_PATH);
  }

  test('lists requesters and their messages', async () => {
    renderCircle(adminWithRequests, {
      [REQUESTS_PATH]: () => jsonResponse(requestsPage()),
    });

    expect(await screen.findByText('Fake Member1')).toBeTruthy();
    expect(screen.getByText('Join requests (2)')).toBeTruthy();
    expect(screen.getByText('I live on Oak Street.')).toBeTruthy();
    expect(screen.getByText('Fake Member2')).toBeTruthy();
  });

  test('does not load requests when there are none', async () => {
    const { apiFetch } = renderCircle({ is_member: true, is_admin: true });

    expect(await screen.findByText("You're an admin")).toBeTruthy();
    expect(screen.queryByTestId('join-requests-section')).toBeNull();
    expect(requestCalls(apiFetch)).toHaveLength(0);
  });

  function pressDecision(name: 'Approve' | 'Reject', id = REQUEST_ID) {
    fireEvent.press(
      within(screen.getByTestId(`join-request-${id}`)).getByRole('button', {
        name,
      }),
    );
  }

  test('approve posts the decision and refetches', async () => {
    const approvePath = `${REQUESTS_PATH}/${REQUEST_ID}/approve`;
    const { apiFetch } = renderCircle(adminWithRequests, {
      [REQUESTS_PATH]: () => jsonResponse(requestsPage()),
      [approvePath]: () =>
        jsonResponse({ join_request: { id: REQUEST_ID, status: 'approved' } }),
    });

    await screen.findByText('Fake Member1');
    pressDecision('Approve');

    await waitFor(() => expect(requestCalls(apiFetch)).toHaveLength(2));
    expect(writeCalls(apiFetch)).toEqual([[approvePath, { method: 'POST' }]]);
    expect(
      apiFetch.mock.calls.filter(([path]) => path === DETAIL_PATH),
    ).toHaveLength(2);
  });

  test.each([
    ['with a message', '  Try Elm Street.  ', { message: 'Try Elm Street.' }],
    ['without a message', '   ', undefined],
  ])('rejects %s after confirming', async (_label, typed, body) => {
    const rejectPath = `${REQUESTS_PATH}/${REQUEST_ID}/reject`;
    const { apiFetch } = renderCircle(adminWithRequests, {
      [REQUESTS_PATH]: () => jsonResponse(requestsPage()),
      [rejectPath]: () =>
        jsonResponse({ join_request: { id: REQUEST_ID, status: 'rejected' } }),
    });

    await screen.findByText('Fake Member1');
    pressDecision('Reject');
    expect(writeCalls(apiFetch)).toHaveLength(0);

    fireEvent.changeText(screen.getByLabelText('Message (optional)'), typed);
    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));

    await waitFor(() => expect(requestCalls(apiFetch)).toHaveLength(2));
    await waitFor(() =>
      expect(screen.queryByTestId('confirm-dialog')).not.toBeOnTheScreen(),
    );
    const [[path, init]] = writeCalls(apiFetch);
    expect(path).toBe(rejectPath);
    expect(init?.body ? JSON.parse(init.body as string) : undefined).toEqual(
      body,
    );
  });

  test('does not carry a message over to another requester', async () => {
    renderCircle(adminWithRequests, {
      [REQUESTS_PATH]: () => jsonResponse(requestsPage()),
    });

    await screen.findByText('Fake Member1');
    pressDecision('Reject');
    fireEvent.changeText(
      screen.getByLabelText('Message (optional)'),
      'For the first person',
    );
    fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    pressDecision('Reject', OTHER_REQUEST_ID);

    expect(screen.getByLabelText('Message (optional)').props.value).toBe('');
    expect(
      screen.getByText("Fake Member2 won't be added to the circle."),
    ).toBeTruthy();
  });

  test('keeps the message when a rejection fails', async () => {
    renderCircle(adminWithRequests, {
      [REQUESTS_PATH]: () => jsonResponse(requestsPage()),
      [`${REQUESTS_PATH}/${REQUEST_ID}/reject`]: () =>
        apiError('FORBIDDEN', 'You must be an admin.', 403),
    });

    await screen.findByText('Fake Member1');
    pressDecision('Reject');
    fireEvent.changeText(
      screen.getByLabelText('Message (optional)'),
      'Try Elm Street.',
    );
    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));

    expect(await screen.findByTestId('confirm-dialog-error')).toHaveTextContent(
      'You must be an admin.',
    );
    expect(screen.getByLabelText('Message (optional)').props.value).toBe(
      'Try Elm Street.',
    );
    expect(screen.queryByTestId('join-request-error')).toBeNull();
  });

  test('shows a failed decision on its row only', async () => {
    renderCircle(adminWithRequests, {
      [REQUESTS_PATH]: () => jsonResponse(requestsPage()),
      [`${REQUESTS_PATH}/${REQUEST_ID}/approve`]: () =>
        apiError('FORBIDDEN', 'This request was already handled.', 403),
    });

    await screen.findByText('Fake Member1');
    fireEvent.press(
      within(screen.getByTestId(`join-request-${REQUEST_ID}`)).getByRole(
        'button',
        { name: 'Approve' },
      ),
    );

    expect(
      await within(
        screen.getByTestId(`join-request-${REQUEST_ID}`),
      ).findByTestId('join-request-error'),
    ).toHaveTextContent('This request was already handled.');
    expect(
      within(
        screen.getByTestId(`join-request-${OTHER_REQUEST_ID}`),
      ).queryByTestId('join-request-error'),
    ).toBeNull();
  });
});

describe('<CircleDetailScreen /> member actions', () => {
  const plainMember = buildMember(1);
  const otherAdmin = buildMember(2, true);
  const members = [adaMember, plainMember, otherAdmin];

  function renderAsAda(
    overrides: CirclePayload = {},
    writes: Record<string, () => Response | Promise<Response>> = {},
  ) {
    const apiFetch = buildApi(
      buildCircle({
        is_member: true,
        is_admin: true,
        members,
        members_total: members.length,
        ...overrides,
      }),
      writes,
    );

    mockSession({
      authenticatedApiFetch: apiFetch as unknown as ApiFetch,
      user: {
        id: adaMember.user.id,
        email: 'ada@example.com',
        email_confirmed: true,
        first_name: 'Ada',
        last_name: 'Example',
        full_name: 'Ada Example',
        profile_image_url: null,
      },
    });
    setParams(CIRCLE_ID);
    renderWithProviders(<CircleDetailScreen />);

    return apiFetch;
  }

  test('offers actions on other rows only', async () => {
    renderAsAda();

    expect(
      await screen.findByTestId(`member-actions-${plainMember.user.id}`),
    ).toBeTruthy();
    expect(
      screen.getByTestId(`member-actions-${otherAdmin.user.id}`),
    ).toBeTruthy();
    expect(
      screen.queryByTestId(`member-actions-${adaMember.user.id}`),
    ).toBeNull();
  });

  test('offers no actions to a non-admin', async () => {
    renderAsAda({ is_admin: false });

    expect(await screen.findByText('Fake Member1')).toBeTruthy();
    expect(screen.queryByLabelText(/^Manage /)).toBeNull();
  });

  test('offers Make admin to a plain member and confirms it', async () => {
    const adminPath = `${DETAIL_PATH}/admins/${plainMember.user.id}`;
    const apiFetch = renderAsAda(
      {},
      { [adminPath]: () => jsonResponse({ user_id: plainMember.user.id }) },
    );

    fireEvent.press(
      await screen.findByTestId(`member-actions-${plainMember.user.id}`),
    );

    const sheet = screen.getByTestId('option-sheet');

    expect(within(sheet).getByText('Make admin')).toBeTruthy();
    expect(within(sheet).getByText('Remove from circle')).toBeTruthy();
    expect(within(sheet).queryByText('Remove admin')).toBeNull();

    fireEvent.press(screen.getByTestId('option-make-admin'));
    expect(await screen.findByTestId('confirm-dialog')).toHaveTextContent(
      'Make Fake Member1 an admin?',
      { exact: false },
    );
    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));

    await waitFor(() =>
      expect(writeCalls(apiFetch)).toEqual([[adminPath, { method: 'POST' }]]),
    );
    await waitFor(() =>
      expect(screen.queryByTestId('confirm-dialog')).not.toBeOnTheScreen(),
    );
  });

  test('offers Remove admin to an admin', async () => {
    const adminPath = `${DETAIL_PATH}/admins/${otherAdmin.user.id}`;
    const apiFetch = renderAsAda(
      {},
      { [adminPath]: () => jsonResponse({ user_id: otherAdmin.user.id }) },
    );

    fireEvent.press(
      await screen.findByTestId(`member-actions-${otherAdmin.user.id}`),
    );
    expect(screen.queryByTestId('option-make-admin')).toBeNull();
    fireEvent.press(screen.getByTestId('option-remove-admin'));
    fireEvent.press(await screen.findByTestId('confirm-dialog-confirm'));

    await waitFor(() =>
      expect(writeCalls(apiFetch)).toEqual([[adminPath, { method: 'DELETE' }]]),
    );
  });

  test('removes a member, and shows a failure in the dialog', async () => {
    const memberPath = `${DETAIL_PATH}/members/${plainMember.user.id}`;
    const apiFetch = renderAsAda(
      {},
      {
        [memberPath]: () =>
          apiError('FORBIDDEN', 'You cannot remove this member.', 403),
      },
    );

    fireEvent.press(
      await screen.findByTestId(`member-actions-${plainMember.user.id}`),
    );
    fireEvent.press(screen.getByTestId('option-remove'));
    expect(await screen.findByTestId('confirm-dialog')).toHaveTextContent(
      'Remove Fake Member1 from the circle?',
      { exact: false },
    );
    fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));

    expect(await screen.findByTestId('confirm-dialog-error')).toHaveTextContent(
      'You cannot remove this member.',
    );
    expect(writeCalls(apiFetch)).toEqual([[memberPath, { method: 'DELETE' }]]);
  });
});

describe('<CircleDetailScreen /> notices', () => {
  test('explains a failed address after creating', async () => {
    jest
      .mocked(useLocalSearchParams)
      .mockReturnValue({ id: CIRCLE_ID, notice: 'geocoding-failed' });
    mockSession({
      authenticatedApiFetch: buildApi(
        buildCircle({ is_member: true, is_admin: true }),
      ) as unknown as ApiFetch,
    });
    renderWithProviders(<CircleDetailScreen />);

    expect(await screen.findByTestId('circle-notice')).toHaveTextContent(
      "couldn't find that address",
      { exact: false },
    );
  });

  test('ignores an unknown notice', async () => {
    jest
      .mocked(useLocalSearchParams)
      .mockReturnValue({ id: CIRCLE_ID, notice: 'something-else' });
    mockSession({
      authenticatedApiFetch: buildApi(buildCircle()) as unknown as ApiFetch,
    });
    renderWithProviders(<CircleDetailScreen />);

    expect(await screen.findByText('Oak Street Tool Library')).toBeTruthy();
    expect(screen.queryByTestId('circle-notice')).toBeNull();
  });
});
