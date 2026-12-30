import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react-native';

import { RequestTimeoutError } from '../../lib/api';
import { requestKeys } from '../../lib/queryKeys';
import MockFontAwesome6 from '../../test-utils/mockFontAwesome6';
import {
  defaultProfileFixture,
  getRequestBody,
  jsonResponse,
  mockApiFetch,
  mockSession,
  renderWithProviders,
  type MockRoute,
} from '../../test-utils/renderWithProviders';
import { NewRequestScreen } from '../NewRequestScreen';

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
  Stack: {
    Screen: ({
      options,
    }: {
      options?: { headerLeft?: () => React.ReactNode };
    }) => options?.headerLeft?.() ?? null,
  },
  useRouter: () => ({ replace: mockReplace, back: mockBack }),
  useLocalSearchParams: jest.fn(() => ({})),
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

const NEW_ID = 'b2222222-2222-4222-8222-222222222222';

const CREATED_RESPONSE = {
  request: {
    id: NEW_ID,
    title: 'Melon baller',
    description: null,
    seeking: 'either',
    visibility: 'circles',
    status: 'open',
    expires_at: '2099-07-01T23:59:59+00:00',
    fulfilled_at: null,
    created_at: '2026-06-01T12:00:00+00:00',
    user: {
      id: 'fake-user-1',
      first_name: 'Fake',
      last_name: 'Member',
      full_name: 'Fake Member',
      profile_image_url: null,
    },
    distance: null,
  },
};

const SERVER_ERROR = jsonResponse(
  { error: { code: 'INTERNAL_ERROR', message: 'Server error.' } },
  500,
);

function renderScreen(routes?: Record<string, MockRoute>) {
  const apiFetch = mockApiFetch({
    // No location: the form defaults to circles and shows the profile hint.
    '/me/profile': { user: defaultProfileFixture },
    ...routes,
  });
  mockSession({ authenticatedApiFetch: apiFetch });
  const result = renderWithProviders(<NewRequestScreen />);

  return { apiFetch, queryClient: result.queryClient };
}

async function settle() {
  await screen.findByTestId('request-location-hint');
}

async function fillForm() {
  await settle();
  fireEvent.changeText(screen.getByTestId('field-title'), '  Melon baller ');
}

function submit() {
  fireEvent.press(screen.getByRole('button', { name: 'Post request' }));
}

function leave() {
  const event: LeaveEvent = {
    preventDefault: jest.fn(),
    data: { action: { type: 'GO_BACK' } },
  };

  act(() => mockListeners.beforeRemove(event));

  return event;
}

function postBodies(apiFetch: ReturnType<typeof mockApiFetch>) {
  return apiFetch.mock.calls
    .filter(([path, init]) => path === '/requests' && init?.method === 'POST')
    .map(([, init]) => getRequestBody(init));
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('new request screen', () => {
  test('posts the request and opens it', async () => {
    const { apiFetch } = renderScreen({ 'POST /requests': CREATED_RESPONSE });

    await fillForm();
    submit();

    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith(`/request/${NEW_ID}`),
    );
    const bodies = postBodies(apiFetch) as Record<string, unknown>[];
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toEqual({
      title: 'Melon baller',
      description: null,
      expires_at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      seeking: 'either',
      visibility: 'circles',
    });
    expect(leave().preventDefault).not.toHaveBeenCalled();
  });

  test('shows a 422 beside its field', async () => {
    renderScreen({
      'POST /requests': jsonResponse(
        {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid input.',
            details: { expires_at: ['Too far in the future.'] },
          },
        },
        422,
      ),
    });

    await fillForm();
    submit();

    expect(
      await screen.findByTestId('field-error-expires_at'),
    ).toHaveTextContent('Too far in the future.');
    expect(screen.queryByTestId('request-unconfirmed')).toBeNull();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  test('shows a 400 as the form message', async () => {
    renderScreen({
      'POST /requests': jsonResponse(
        {
          error: {
            code: 'BAD_REQUEST',
            message: 'Public requests need a location on your profile.',
          },
        },
        400,
      ),
    });

    await fillForm();
    submit();

    expect(await screen.findByTestId('request-form-error')).toHaveTextContent(
      'Public requests need a location on your profile.',
    );
    expect(screen.queryByTestId('request-unconfirmed')).toBeNull();
  });

  test.each([
    [
      'a timeout',
      () => {
        throw new RequestTimeoutError();
      },
    ],
    ['a 500', () => SERVER_ERROR],
  ])(
    'after %s, says the post is unconfirmed and never resubmits',
    async (_label, route) => {
      const { apiFetch, queryClient } = renderScreen({
        'POST /requests': route,
      });
      const invalidate = jest.spyOn(queryClient, 'invalidateQueries');

      await fillForm();
      submit();

      const notice = await screen.findByTestId('request-unconfirmed');
      expect(
        within(notice).getByText(
          "We couldn't confirm your request was posted. Check My requests before trying again.",
        ),
      ).toBeTruthy();
      expect(screen.queryByTestId('request-form-error')).toBeNull();
      expect(invalidate).toHaveBeenCalledWith(
        expect.objectContaining({
          queryKey: requestKeys.all,
          refetchType: 'none',
        }),
      );
      expect(postBodies(apiFetch)).toHaveLength(1);
      expect(mockReplace).not.toHaveBeenCalled();

      fireEvent.press(
        within(notice).getByRole('button', { name: 'View my requests' }),
      );
      expect(mockReplace).toHaveBeenCalledWith('/profile/requests');
      expect(leave().preventDefault).not.toHaveBeenCalled();
      expect(postBodies(apiFetch)).toHaveLength(1);
    },
  );

  test('keeps Post request disabled after a timeout, even after an edit', async () => {
    const { apiFetch } = renderScreen({
      'POST /requests': () => {
        throw new RequestTimeoutError();
      },
    });

    await fillForm();
    submit();

    const notice = await screen.findByTestId('request-unconfirmed');
    expect(
      within(notice).getByText(
        "If it isn't there, go back and start a new request.",
      ),
    ).toBeTruthy();
    const button = screen.getByRole('button', { name: 'Post request' });
    expect(button).toBeDisabled();
    submit();
    expect(postBodies(apiFetch)).toHaveLength(1);

    fireEvent.changeText(screen.getByTestId('field-title'), 'Melon ballers');
    expect(screen.getByTestId('request-unconfirmed')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Post request' })).toBeDisabled();
    submit();
    await act(async () => {
      await Promise.resolve();
    });
    expect(postBodies(apiFetch)).toHaveLength(1);
  });

  test('leaves without a discard prompt once a post is unconfirmed', async () => {
    renderScreen({
      'POST /requests': () => {
        throw new RequestTimeoutError();
      },
    });

    await fillForm();
    submit();
    await screen.findByTestId('request-unconfirmed');

    expect(leave().preventDefault).not.toHaveBeenCalled();
    expect(screen.queryByText('Discard this request?')).toBeNull();
  });

  test('lets the member resubmit after fixing a 4xx', async () => {
    let calls = 0;
    const { apiFetch } = renderScreen({
      'POST /requests': () => {
        calls += 1;
        return calls === 1
          ? jsonResponse(
              {
                error: {
                  code: 'VALIDATION_ERROR',
                  message: 'Invalid input.',
                  details: { title: ['Title is too vague.'] },
                },
              },
              422,
            )
          : jsonResponse(CREATED_RESPONSE, 201);
      },
    });

    await fillForm();
    submit();
    expect(await screen.findByTestId('field-error-title')).toHaveTextContent(
      'Title is too vague.',
    );
    expect(screen.getByRole('button', { name: 'Post request' })).toBeEnabled();

    // Clearing the error notifies on a timer, so flush it inside act.
    await act(async () => {
      fireEvent.changeText(
        screen.getByTestId('field-title'),
        'Melon baller, small',
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(screen.queryByTestId('field-error-title')).toBeNull();
    submit();

    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith(`/request/${NEW_ID}`),
    );
    expect(postBodies(apiFetch)).toHaveLength(2);
  });

  test('offers a Cancel button in the header', async () => {
    renderScreen();
    await settle();

    fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(mockBack).toHaveBeenCalled();
  });

  test('leaves a clean form without asking', async () => {
    renderScreen();
    await settle();

    expect(leave().preventDefault).not.toHaveBeenCalled();
    expect(screen.queryByText('Discard this request?')).toBeNull();
  });

  test('asks before discarding a dirty form', async () => {
    renderScreen();
    await fillForm();

    const event = leave();
    expect(event.preventDefault).toHaveBeenCalled();
    expect(screen.getByText('Discard this request?')).toBeTruthy();
    expect(screen.getByText("Your changes won't be saved.")).toBeTruthy();

    fireEvent.press(screen.getByRole('button', { name: 'Discard' }));
    expect(mockNavigation.dispatch).toHaveBeenCalledWith({ type: 'GO_BACK' });
  });
});
