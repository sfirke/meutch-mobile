import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { useLocalSearchParams } from 'expo-router';
import { Linking } from 'react-native';

import type { UserSummary } from '../../lib/parse';
import type { RequestConversation, RequestSummary } from '../../lib/requests';
import MockFontAwesome6 from '../../test-utils/mockFontAwesome6';
import {
  getRequestBody,
  jsonResponse,
  mockSession,
  renderWithProviders,
} from '../../test-utils/renderWithProviders';
import { RequestDetailScreen } from '../RequestDetailScreen';

jest.mock('../../session/SessionProvider', () => ({
  useSession: jest.fn(),
}));

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockReplace = jest.fn();
const mockCanGoBack = jest.fn(() => true);

jest.mock('expo-router', () => ({
  Stack: { Screen: jest.fn(() => null) },
  useFocusEffect: jest.fn(),
  useLocalSearchParams: jest.fn(),
  useRouter: () => ({
    push: mockPush,
    back: mockBack,
    replace: mockReplace,
    canGoBack: mockCanGoBack,
  }),
}));

// Built separately; a stub that exposes its props is enough here.
jest.mock('../../components/RequestOwnerActions', () => {
  const { Pressable, Text } = jest.requireActual('react-native');

  return {
    RequestOwnerActions: ({
      onDeleted,
      viewerId,
    }: {
      onDeleted: () => void;
      viewerId: string;
    }) => (
      <Pressable onPress={onDeleted} testID="request-owner-actions">
        <Text>{`Owner actions for ${viewerId}`}</Text>
      </Pressable>
    ),
  };
});

jest.mock('@expo/vector-icons/FontAwesome6', () => MockFontAwesome6);

const REQUEST_ID = 'b2222222-2222-4222-8222-222222222222';
const MESSAGE_ID = 'e5555555-5555-4555-8555-555555555555';
const VIEWER_ID = 'fake-user-1';

const requester: UserSummary = {
  id: 'a1111111-1111-4111-8111-111111111111',
  first_name: 'Ada',
  last_name: 'Example',
  full_name: 'Ada Example',
  profile_image_url: null,
  profile_viewable: false,
};

const responder: UserSummary = {
  id: 'c3333333-3333-4333-8333-333333333333',
  first_name: 'Bo',
  last_name: 'Sample',
  full_name: 'Bo Sample',
  profile_image_url: null,
  profile_viewable: false,
};

function buildRequest(overrides?: Partial<RequestSummary>): RequestSummary {
  return {
    id: REQUEST_ID,
    title: 'Extension ladder',
    description: 'For a weekend gutter job.',
    seeking: 'loan',
    visibility: 'public',
    status: 'open',
    expires_at: '2099-01-15T00:00:00',
    fulfilled_at: null,
    created_at: '2026-05-26T18:30:00+00:00',
    user: requester,
    distance: '2 miles',
    ...overrides,
  };
}

type RenderOptions = {
  id?: string | string[];
  request?: Partial<RequestSummary>;
  conversations?: RequestConversation[];
  asOwner?: boolean;
};

function mockFetch(asOwner = false) {
  const authenticatedApiFetch = jest.fn();

  mockSession({
    authenticatedApiFetch,
    user: {
      id: asOwner ? requester.id : VIEWER_ID,
      email: 'fake.member@example.com',
      email_confirmed: true,
      first_name: 'Fake',
      last_name: 'Member',
      full_name: 'Fake Member',
      profile_image_url: null,
    },
  });

  return authenticatedApiFetch;
}

function setParams(id: string | string[] | undefined) {
  jest
    .mocked(useLocalSearchParams)
    .mockReturnValue(id === undefined ? {} : { id });
}

function renderScreen(options: RenderOptions = {}) {
  const request = buildRequest(options.request);
  const authenticatedApiFetch = mockFetch(options.asOwner);

  authenticatedApiFetch.mockImplementation(
    async (path: string, init?: RequestInit) => {
      if (path === '/messages' && init?.method === 'POST') {
        return jsonResponse(
          {
            message: {
              id: MESSAGE_ID,
              body: 'I have one you can borrow.',
              timestamp: '2026-05-27T10:00:00+00:00',
              is_read: false,
              sender: { ...responder, id: VIEWER_ID },
              recipient: requester,
            },
          },
          201,
        );
      }

      return jsonResponse({
        request,
        conversations: options.conversations ?? [],
      });
    },
  );
  setParams(options.id ?? REQUEST_ID);
  renderWithProviders(<RequestDetailScreen />);

  return { authenticatedApiFetch, request };
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('<RequestDetailScreen />', () => {
  test('requests the request by id and renders its details', async () => {
    const { authenticatedApiFetch } = renderScreen();

    expect(screen.getByLabelText('Loading request')).toBeTruthy();
    expect(await screen.findByText('Extension ladder')).toBeTruthy();
    expect(authenticatedApiFetch.mock.calls[0][0]).toBe(
      `/requests/${REQUEST_ID}`,
    );
    expect(screen.getByText('For a weekend gutter job.')).toBeTruthy();
    expect(screen.getByText('Ada Example')).toBeTruthy();
    expect(screen.getByText('Open')).toBeTruthy();
    expect(screen.getByText('Expires Jan 15, 2099.')).toBeTruthy();
    expect(screen.getByText('Seeking a loan')).toBeTruthy();
    expect(screen.getByText('Public')).toBeTruthy();
    expect(screen.getByText('2 miles')).toBeTruthy();
  });

  test('sends a message to the requester and opens the thread', async () => {
    const { authenticatedApiFetch } = renderScreen();

    fireEvent.changeText(
      await screen.findByLabelText('Message'),
      '  I have one you can borrow.  ',
    );
    fireEvent.press(screen.getByRole('button', { name: 'Send message' }));

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith(`/message/${MESSAGE_ID}`);
    });

    const [path, init] = authenticatedApiFetch.mock.calls.find(
      ([calledPath]) => calledPath === '/messages',
    ) as [string, RequestInit];

    expect(path).toBe('/messages');
    expect(getRequestBody(init)).toEqual({
      request_id: REQUEST_ID,
      body: 'I have one you can borrow.',
    });
  });

  test('keeps the send button disabled until there is a message', async () => {
    renderScreen();

    const send = await screen.findByRole('button', { name: 'Send message' });

    expect(send.props.accessibilityState).toEqual({ disabled: true });
  });

  test('shows why a message failed to send', async () => {
    const { authenticatedApiFetch } = renderScreen();

    authenticatedApiFetch.mockImplementation(
      async (path: string, init?: RequestInit) =>
        path === '/messages' && init?.method === 'POST'
          ? jsonResponse(
              {
                error: {
                  code: 'VALIDATION_ERROR',
                  message: 'Invalid.',
                  details: { body: ['Message is too long.'] },
                },
              },
              422,
            )
          : jsonResponse({ request: buildRequest(), conversations: [] }),
    );

    fireEvent.changeText(await screen.findByLabelText('Message'), 'Hello');
    fireEvent.press(screen.getByRole('button', { name: 'Send message' }));

    expect(await screen.findByText('Message is too long.')).toBeTruthy();
    expect(mockPush).not.toHaveBeenCalled();
  });

  test('offers one of my items on an open request', async () => {
    renderScreen();

    fireEvent.press(await screen.findByTestId('request-offer-item'));

    expect(mockPush).toHaveBeenCalledWith(`/request/${REQUEST_ID}/offer`);
    expect(screen.queryByTestId('request-owner-actions')).toBeNull();
  });

  test('closes messaging on a fulfilled request', async () => {
    renderScreen({
      request: {
        status: 'fulfilled',
        fulfilled_at: '2026-06-02T12:00:00+00:00',
      },
    });

    expect(await screen.findByText('Found on Jun 2, 2026.')).toBeTruthy();
    expect(
      screen.getByText('Messaging is closed for this request.'),
    ).toBeTruthy();
    expect(screen.queryByLabelText('Message')).toBeNull();
    expect(screen.queryByTestId('request-offer-item')).toBeNull();
  });

  test('closes messaging once the request has expired', async () => {
    renderScreen({ request: { expires_at: '2020-03-01T00:00:00' } });

    expect(await screen.findByText('Expired on Mar 1, 2020.')).toBeTruthy();
    expect(screen.queryByLabelText('Message')).toBeNull();
    expect(screen.queryByTestId('request-offer-item')).toBeNull();
  });

  test('shows the owner their conversations instead of a composer', async () => {
    renderScreen({
      asOwner: true,
      conversations: [
        {
          other_user: responder,
          latest_message: {
            id: MESSAGE_ID,
            body: 'I have a ladder.',
            timestamp: '2026-05-27T10:00:00+00:00',
            is_read: true,
          },
        },
      ],
    });

    expect(await screen.findByText('You')).toBeTruthy();
    expect(screen.queryByLabelText('Message')).toBeNull();
    expect(screen.getByText('I have a ladder.')).toBeTruthy();

    fireEvent.press(
      screen.getByRole('button', { name: 'Conversation with Bo Sample' }),
    );

    expect(mockPush).toHaveBeenCalledWith(`/message/${MESSAGE_ID}`);
  });

  test('shows the owner their actions and no offer button', async () => {
    renderScreen({ asOwner: true });

    expect(await screen.findByTestId('request-owner-actions')).toBeTruthy();
    expect(screen.getByText(`Owner actions for ${requester.id}`)).toBeTruthy();
    expect(screen.queryByTestId('request-offer-item')).toBeNull();
  });

  test('goes back once the owner deletes the request', async () => {
    renderScreen({ asOwner: true });

    fireEvent.press(await screen.findByTestId('request-owner-actions'));

    expect(mockBack).toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  test('falls back to the feed after a delete with nothing to go back to', async () => {
    mockCanGoBack.mockReturnValueOnce(false);
    renderScreen({ asOwner: true });

    fireEvent.press(await screen.findByTestId('request-owner-actions'));

    expect(mockReplace).toHaveBeenCalledWith('/(tabs)');
    expect(mockBack).not.toHaveBeenCalled();
  });

  test('tells the owner when nobody has messaged yet', async () => {
    renderScreen({ asOwner: true });

    expect(
      await screen.findByText('No one has messaged you about this yet.'),
    ).toBeTruthy();
  });

  test('links to the requester profile when viewable', async () => {
    renderScreen({
      request: { user: { ...requester, profile_viewable: true } },
    });

    fireEvent.press(
      await screen.findByRole('link', {
        name: "View Ada Example's profile",
      }),
    );

    expect(mockPush).toHaveBeenCalledWith(`/user/${requester.id}`);
  });

  test('has no profile link when the requester is not viewable', async () => {
    renderScreen();

    expect(await screen.findByText('Ada Example')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
  });

  test('has no profile link for the owner viewing their own request', async () => {
    renderScreen({
      asOwner: true,
      request: { user: { ...requester, profile_viewable: true } },
    });

    expect(await screen.findByText('You')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
  });
});

describe('<RequestDetailScreen /> errors', () => {
  test('explains a 403 without offering a retry', async () => {
    const authenticatedApiFetch = mockFetch();

    authenticatedApiFetch.mockResolvedValue(
      jsonResponse(
        { error: { code: 'FORBIDDEN', message: 'Not allowed.' } },
        403,
      ),
    );
    setParams(REQUEST_ID);
    renderWithProviders(<RequestDetailScreen />);

    expect(await screen.findByText("You can't see this request")).toBeTruthy();
    expect(screen.queryByLabelText('Try again')).toBeNull();
  });

  test('explains a 404 without offering a retry', async () => {
    const authenticatedApiFetch = mockFetch();

    authenticatedApiFetch.mockResolvedValue(
      jsonResponse({ error: { code: 'NOT_FOUND', message: 'Gone.' } }, 404),
    );
    setParams(REQUEST_ID);
    renderWithProviders(<RequestDetailScreen />);

    expect(await screen.findByText('This request is gone')).toBeTruthy();
    expect(screen.queryByLabelText('Try again')).toBeNull();
  });

  test('shows the missing state for an id that is not a uuid', async () => {
    const authenticatedApiFetch = mockFetch();

    setParams('not-a-uuid');
    renderWithProviders(<RequestDetailScreen />);

    expect(await screen.findByText('This request is gone')).toBeTruthy();
    expect(authenticatedApiFetch).not.toHaveBeenCalled();
  });
});

describe('<RequestDetailScreen /> description links', () => {
  test('opens a url in the text in the browser', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);

    renderScreen({ request: { description: 'See https://example.org/path' } });

    fireEvent.press(
      await screen.findByRole('link', { name: 'https://example.org/path' }),
    );

    expect(openURL).toHaveBeenCalledWith('https://example.org/path');
  });
});
