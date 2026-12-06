import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { useLocalSearchParams } from 'expo-router';

import { RequestTimeoutError } from '../../lib/api';
import MockFontAwesome6 from '../../test-utils/mockFontAwesome6';
import {
  getRequestBody,
  jsonResponse,
  mockApiFetch,
  mockSession,
  renderWithProviders,
  type MockRoute,
} from '../../test-utils/renderWithProviders';
import {
  RESPOND_COUNTER_THRESHOLD,
  RespondToRequestScreen,
} from '../RespondToRequestScreen';

jest.mock('../../session/SessionProvider', () => ({ useSession: jest.fn() }));

type LeaveEvent = {
  preventDefault: jest.Mock;
  data: { action: { type: string } };
};

const mockReplace = jest.fn();
const mockBack = jest.fn();
const mockListeners: Record<string, (event: LeaveEvent) => void> = {};
const mockNavigation = {
  addListener: jest.fn(
    (name: string, listener: (event: LeaveEvent) => void) => {
      mockListeners[name] = listener;
      return () => undefined;
    },
  ),
  dispatch: jest.fn(),
};

jest.mock('expo-router', () => ({
  Stack: { Screen: jest.fn(() => null) },
  useRouter: () => ({ replace: mockReplace, back: mockBack }),
  useLocalSearchParams: jest.fn(),
  useFocusEffect: jest.fn(),
  useNavigation: () => mockNavigation,
}));

jest.mock('expo-router/react-navigation', () => ({
  usePreventRemove: (
    prevent: boolean,
    callback: (event: { data: LeaveEvent['data'] }) => void,
  ) => {
    mockNavigation.addListener('beforeRemove', (event: LeaveEvent) => {
      if (prevent) {
        event.preventDefault();
        callback({ data: event.data });
      }
    });
  },
}));

jest.mock('@expo/vector-icons/FontAwesome6', () => MockFontAwesome6);

const REQUEST_ID = 'd2222222-2222-4222-8222-222222222222';
const ITEM_ID = 'b3333333-3333-4333-8333-333333333333';
const MESSAGE_ID = 'e5555555-5555-4555-8555-555555555555';
const RESPOND_PATH = `/requests/${REQUEST_ID}/respond/${ITEM_ID}`;

const SUGGESTED =
  "Hi Ada! I have a Step ladder that might help with your request for 'Extension ladder'.";
const MISMATCH = 'Ada is hoping for a giveaway, and this item is for lending.';
const GAP =
  "Only your circles can open this giveaway's page, and Ada is not in any of them.";

const ada = {
  id: 'a1111111-1111-4111-8111-111111111111',
  first_name: 'Ada',
  last_name: 'Example',
  full_name: 'Ada Example',
  profile_image_url: null,
  profile_viewable: false,
};

const bo = { ...ada, id: 'c3333333-3333-4333-8333-333333333333' };

function buildDraft(overrides?: Record<string, unknown>) {
  return {
    suggested_body: SUGGESTED,
    seeking_mismatch: MISMATCH,
    visibility_gap: GAP,
    ...overrides,
  };
}

function buildMessage(body: string) {
  return {
    message: {
      id: MESSAGE_ID,
      body,
      timestamp: '2026-05-30T12:00:00+00:00',
      is_read: false,
      sender: bo,
      recipient: ada,
    },
  };
}

function errorResponse(status: number, code: string, message: string) {
  return jsonResponse({ error: { code, message } }, status);
}

function renderScreen(routes: Record<string, MockRoute>) {
  const apiFetch = mockApiFetch(routes);
  mockSession({ authenticatedApiFetch: apiFetch });
  jest
    .mocked(useLocalSearchParams)
    .mockReturnValue({ id: REQUEST_ID, itemId: ITEM_ID });
  renderWithProviders(<RespondToRequestScreen />);

  return apiFetch;
}

function postCalls(apiFetch: ReturnType<typeof mockApiFetch>) {
  return apiFetch.mock.calls.filter(([, init]) => init?.method === 'POST');
}

function sendButton() {
  return screen.getByRole('button', { name: 'Send' });
}

function leave() {
  const event: LeaveEvent = {
    preventDefault: jest.fn(),
    data: { action: { type: 'GO_BACK' } },
  };

  act(() => mockListeners.beforeRemove(event));

  return event;
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('<RespondToRequestScreen />', () => {
  test('prefills the suggested message and shows both warnings', async () => {
    const apiFetch = renderScreen({ [`GET ${RESPOND_PATH}`]: buildDraft() });

    expect(screen.getByLabelText('Loading message')).toBeTruthy();

    const input = await screen.findByLabelText('Message');

    expect(input.props.value).toBe(SUGGESTED);
    expect(screen.getByTestId('respond-seeking-mismatch')).toBeTruthy();
    expect(screen.getByText(MISMATCH)).toBeTruthy();
    expect(screen.getByTestId('respond-visibility-gap')).toBeTruthy();
    expect(screen.getByText(GAP)).toBeTruthy();
    expect(apiFetch.mock.calls[0][0]).toBe(RESPOND_PATH);
    // The counter stays hidden until the message nears the limit.
    expect(screen.queryByTestId('respond-message-counter')).toBeNull();
  });

  test('omits warnings the draft does not have', async () => {
    renderScreen({
      [`GET ${RESPOND_PATH}`]: buildDraft({
        seeking_mismatch: null,
        visibility_gap: null,
      }),
    });

    expect(await screen.findByLabelText('Message')).toBeTruthy();
    expect(screen.queryByTestId('respond-seeking-mismatch')).toBeNull();
    expect(screen.queryByTestId('respond-visibility-gap')).toBeNull();
  });

  test('sends the trimmed message once and opens the thread', async () => {
    const apiFetch = renderScreen({
      [`GET ${RESPOND_PATH}`]: buildDraft(),
      [`POST ${RESPOND_PATH}`]: jsonResponse(buildMessage('Edited'), 201),
    });

    fireEvent.changeText(
      await screen.findByLabelText('Message'),
      '  It is yours to borrow.  ',
    );
    fireEvent.press(sendButton());

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith(`/message/${MESSAGE_ID}`);
    });

    const posts = postCalls(apiFetch);

    expect(posts).toHaveLength(1);
    expect(posts[0][0]).toBe(RESPOND_PATH);
    expect(getRequestBody(posts[0][1])).toEqual({
      body: 'It is yours to borrow.',
    });
  });

  test('shows the counter once the message nears the limit', async () => {
    renderScreen({ [`GET ${RESPOND_PATH}`]: buildDraft() });

    fireEvent.changeText(
      await screen.findByLabelText('Message'),
      'a'.repeat(RESPOND_COUNTER_THRESHOLD + 1),
    );

    expect(screen.getByTestId('respond-message-counter')).toHaveTextContent(
      '901/1000',
    );
  });

  test('disables Send for an empty message', async () => {
    renderScreen({ [`GET ${RESPOND_PATH}`]: buildDraft() });

    fireEvent.changeText(await screen.findByLabelText('Message'), '   ');

    expect(sendButton().props.accessibilityState).toEqual({ disabled: true });
  });

  test("shows the server's reason a draft is refused", async () => {
    renderScreen({
      [`GET ${RESPOND_PATH}`]: errorResponse(
        400,
        'INVALID_ACTION',
        'This request is no longer open.',
      ),
    });

    expect(
      await screen.findByText('This request is no longer open.'),
    ).toBeTruthy();
    expect(screen.queryByLabelText('Message')).toBeNull();
  });

  test("shows the server's reason for a 403 draft", async () => {
    renderScreen({
      [`GET ${RESPOND_PATH}`]: errorResponse(
        403,
        'FORBIDDEN',
        'You can only respond with your own items.',
      ),
    });

    expect(
      await screen.findByText('You can only respond with your own items.'),
    ).toBeTruthy();
  });

  test('shows a send failure inline', async () => {
    renderScreen({
      [`GET ${RESPOND_PATH}`]: buildDraft(),
      [`POST ${RESPOND_PATH}`]: errorResponse(
        400,
        'INVALID_ACTION',
        'This giveaway has already been claimed.',
      ),
    });

    await screen.findByLabelText('Message');
    fireEvent.press(sendButton());

    expect(await screen.findByTestId('respond-error')).toHaveTextContent(
      'This giveaway has already been claimed.',
    );
    expect(mockReplace).not.toHaveBeenCalled();
  });

  test('says the message may have been sent after a timeout', async () => {
    const apiFetch = renderScreen({
      [`GET ${RESPOND_PATH}`]: buildDraft(),
      [`POST ${RESPOND_PATH}`]: () => {
        throw new RequestTimeoutError();
      },
    });

    await screen.findByLabelText('Message');
    fireEvent.press(sendButton());

    expect(
      await screen.findByText(
        "We couldn't confirm your message was sent. Check your conversations before sending again.",
      ),
    ).toBeTruthy();
    expect(postCalls(apiFetch)).toHaveLength(1);
    // Sending again could deliver the message twice.
    expect(sendButton().props.accessibilityState).toEqual({ disabled: true });

    fireEvent.press(screen.getByRole('button', { name: 'Open conversations' }));

    expect(mockReplace).toHaveBeenCalledWith('/(tabs)/inbox');
    expect(postCalls(apiFetch)).toHaveLength(1);
  });

  test('leaves without a discard prompt once a send is unconfirmed', async () => {
    renderScreen({
      [`GET ${RESPOND_PATH}`]: buildDraft(),
      [`POST ${RESPOND_PATH}`]: () => {
        throw new RequestTimeoutError();
      },
    });

    const input = await screen.findByLabelText('Message');
    fireEvent.changeText(input, `${SUGGESTED} Thanks!`);
    fireEvent.press(sendButton());
    await screen.findByTestId('respond-unconfirmed');

    expect(leave().preventDefault).not.toHaveBeenCalled();
    expect(screen.queryByText('Discard this message?')).toBeNull();
  });

  test('asks before discarding an edited message', async () => {
    renderScreen({ [`GET ${RESPOND_PATH}`]: buildDraft() });

    const input = await screen.findByLabelText('Message');

    expect(leave().preventDefault).not.toHaveBeenCalled();

    fireEvent.changeText(input, `${SUGGESTED} Thanks!`);

    expect(leave().preventDefault).toHaveBeenCalled();
    expect(screen.getByText('Discard this message?')).toBeTruthy();
  });

  test('shows the missing state for an item id that is not a uuid', () => {
    const apiFetch = mockApiFetch({});
    mockSession({ authenticatedApiFetch: apiFetch });
    jest
      .mocked(useLocalSearchParams)
      .mockReturnValue({ id: REQUEST_ID, itemId: 'nope' });
    renderWithProviders(<RespondToRequestScreen />);

    expect(screen.getByText("Can't offer this item")).toBeTruthy();
    expect(apiFetch).not.toHaveBeenCalled();
  });
});
