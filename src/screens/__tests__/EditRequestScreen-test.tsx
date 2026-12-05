import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { useLocalSearchParams } from 'expo-router';

import type { ApiFetch } from '../../lib/api';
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
import { EditRequestScreen } from '../EditRequestScreen';

jest.mock('../../session/SessionProvider', () => ({ useSession: jest.fn() }));

const mockReplace = jest.fn();
const mockBack = jest.fn();
const mockNavigation = {
  addListener: jest.fn(() => () => undefined),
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
  useLocalSearchParams: jest.fn(),
  useFocusEffect: jest.fn(),
  useNavigation: () => mockNavigation,
}));

jest.mock('expo-router/react-navigation', () => ({
  usePreventRemove: jest.fn(),
}));

jest.mock('@expo/vector-icons/FontAwesome6', () => MockFontAwesome6);

const REQUEST_ID = 'b2222222-2222-4222-8222-222222222222';
const VIEWER_ID = 'fake-user-1';

const owner = {
  id: VIEWER_ID,
  first_name: 'Fake',
  last_name: 'Member',
  full_name: 'Fake Member',
  profile_image_url: null,
};

const otherMember = {
  id: 'a1111111-1111-4111-8111-111111111111',
  first_name: 'Sam',
  last_name: 'Sample',
  full_name: 'Sam Sample',
  profile_image_url: null,
};

function requestJson(overrides?: Record<string, unknown>) {
  return {
    id: REQUEST_ID,
    title: 'Extension ladder',
    description: 'For gutter cleaning',
    seeking: 'loan',
    visibility: 'circles',
    status: 'open',
    expires_at: '2099-08-01T23:59:59+00:00',
    fulfilled_at: null,
    created_at: '2026-06-01T12:00:00+00:00',
    user: owner,
    distance: null,
    ...overrides,
  };
}

function detailResponse(overrides?: Record<string, unknown>) {
  return { request: requestJson(overrides), conversations: [] };
}

function renderScreen(
  routes?: Record<string, MockRoute>,
  id: string = REQUEST_ID,
  apiFetch: ApiFetch = mockApiFetch({
    '/me/profile': { user: { ...defaultProfileFixture, has_location: true } },
    [`/requests/${REQUEST_ID}`]: detailResponse(),
    ...routes,
  }),
) {
  jest.mocked(useLocalSearchParams).mockReturnValue({ id });
  mockSession({ authenticatedApiFetch: apiFetch });
  renderWithProviders(<EditRequestScreen />);

  return apiFetch;
}

function patchCalls(apiFetch: ApiFetch) {
  return jest
    .mocked(apiFetch)
    .mock.calls.filter(([, init]) => init?.method === 'PATCH');
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('edit request screen', () => {
  test('shows a loading indicator while the request loads', async () => {
    renderScreen(
      undefined,
      REQUEST_ID,
      jest.fn(() => new Promise<Response>(() => undefined)),
    );

    expect(await screen.findByLabelText('Loading request')).toBeTruthy();
  });

  test('shows an error state for an invalid id', () => {
    renderScreen(undefined, 'not-an-id');

    expect(screen.getByText('This request is gone')).toBeTruthy();
    expect(screen.queryByTestId('request-form')).toBeNull();
  });

  test('prefills the form from the request', async () => {
    renderScreen();

    expect(await screen.findByTestId('field-title')).toHaveProp(
      'value',
      'Extension ladder',
    );
    expect(screen.getByTestId('field-description')).toHaveProp(
      'value',
      'For gutter cleaning',
    );
    expect(screen.getByRole('tab', { name: 'Loan only' })).toBeSelected();
    expect(screen.getByRole('tab', { name: 'My circles' })).toBeSelected();
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy();
  });

  test('saves the full payload with PATCH and goes back', async () => {
    const apiFetch = renderScreen({
      [`PATCH /requests/${REQUEST_ID}`]: {
        request: requestJson({ title: 'Tall ladder' }),
      },
    });

    fireEvent.changeText(
      await screen.findByTestId('field-title'),
      'Tall ladder',
    );
    fireEvent.press(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    const calls = patchCalls(apiFetch);
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toBe(`/requests/${REQUEST_ID}`);
    expect(getRequestBody(calls[0][1])).toEqual({
      title: 'Tall ladder',
      description: 'For gutter cleaning',
      expires_at: '2099-08-01',
      seeking: 'loan',
      visibility: 'circles',
    });
    expect(mockReplace).not.toHaveBeenCalled();
  });

  test("shows a not-owner state for someone else's request", async () => {
    renderScreen({
      [`/requests/${REQUEST_ID}`]: detailResponse({ user: otherMember }),
    });

    expect(
      await screen.findByText(
        'Only the person who posted this request can edit it.',
      ),
    ).toBeTruthy();
    expect(screen.getByText("You can't edit this request")).toBeTruthy();
    expect(screen.queryByTestId('request-form')).toBeNull();
  });

  test('shows no form for a found request', async () => {
    renderScreen({
      [`/requests/${REQUEST_ID}`]: detailResponse({
        status: 'fulfilled',
        fulfilled_at: '2026-06-10T12:00:00+00:00',
      }),
    });

    expect(
      await screen.findByText("Found requests can't be edited."),
    ).toBeTruthy();
    expect(screen.queryByTestId('request-form')).toBeNull();
  });

  test('shows the gone state for a 404', async () => {
    renderScreen({
      [`/requests/${REQUEST_ID}`]: jsonResponse(
        { error: { code: 'NOT_FOUND', message: 'Request not found.' } },
        404,
      ),
    });

    expect(await screen.findByText('This request is gone')).toBeTruthy();
    expect(screen.getByText('It may have been deleted.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  test('shows a 409 from the server as the form message', async () => {
    renderScreen({
      [`PATCH /requests/${REQUEST_ID}`]: jsonResponse(
        {
          error: {
            code: 'CONFLICT',
            message: 'Fulfilled requests cannot be edited.',
          },
        },
        409,
      ),
    });

    await screen.findByTestId('field-title');
    fireEvent.press(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByTestId('request-form-error')).toHaveTextContent(
      'Fulfilled requests cannot be edited.',
    );
    expect(mockBack).not.toHaveBeenCalled();
  });

  test('offers a Cancel button in the header', async () => {
    renderScreen();
    await screen.findByTestId('field-title');

    fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(mockBack).toHaveBeenCalled();
  });
});
