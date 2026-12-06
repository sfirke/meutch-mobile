import { act, fireEvent, screen, within } from '@testing-library/react-native';
import * as Location from 'expo-location';

import { apiFetch } from '../../lib/api';
import { openExternalUrl } from '../../lib/openExternalUrl';
import MockFontAwesome6 from '../../test-utils/mockFontAwesome6';
import {
  getRequestBody,
  jsonResponse,
  mockApiFetch,
  renderWithProviders,
  type MockRoute,
} from '../../test-utils/renderWithProviders';
import {
  AGE_CONFIRM_LABEL,
  LOCATION_LATER_HINTS,
  SignUpScreen,
} from '../SignUpScreen';

jest.mock('../../lib/api', () => ({
  ...jest.requireActual('../../lib/api'),
  apiFetch: jest.fn(),
}));

jest.mock('../../lib/openExternalUrl', () => ({ openExternalUrl: jest.fn() }));

jest.mock('../../config/env', () => ({
  ...jest.requireActual('../../config/env'),
  buildWebUrl: (path: string) => `https://meutch.example.com${path}`,
}));

type LeaveEvent = {
  preventDefault: () => void;
  data: { action: { type: string } };
};

const mockBack = jest.fn();
const mockReplace = jest.fn();
const mockPush = jest.fn();
const mockDismissTo = jest.fn();
const mockCanGoBack = jest.fn(() => true);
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
  useRouter: () => ({
    back: mockBack,
    canGoBack: mockCanGoBack,
    dismissTo: mockDismissTo,
    push: mockPush,
    replace: mockReplace,
  }),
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

const EMAIL = 'new.member@example.com';
const PASSWORD = 'not-a-real-password';
const AGE_MESSAGE = 'You must be at least 13 years old to use Meutch.';
const RESEND_MESSAGE =
  'If that account is waiting for confirmation, we sent another email.';

function registeredBody(
  overrides: Partial<{
    email_confirmation_sent: boolean;
    location_method: string;
    geocoding_failed: boolean;
  }> = {},
) {
  return {
    user: {
      id: 'fake-user-2',
      email: EMAIL,
      email_confirmed: false,
      first_name: 'Sam',
      last_name: 'Sample',
      full_name: 'Sam Sample',
      profile_image_url: null,
    },
    email_confirmation_sent: true,
    location_method: 'skip',
    geocoding_failed: false,
    ...overrides,
  };
}

function errorResponse(
  status: number,
  code: string,
  message: string,
  details?: unknown,
) {
  return jsonResponse({ error: { code, message, details } }, status);
}

function mockApi(routes: Record<string, MockRoute>) {
  const fetchMock = mockApiFetch(routes);
  jest.mocked(apiFetch).mockImplementation(fetchMock);

  return fetchMock;
}

function registerCalls(fetchMock: ReturnType<typeof mockApi>) {
  return fetchMock.mock.calls.filter(([path]) => path === '/auth/register');
}

function fillPerson({ password = PASSWORD } = {}) {
  fireEvent.changeText(screen.getByTestId('field-first_name'), ' Sam ');
  fireEvent.changeText(screen.getByTestId('field-last_name'), 'Sample');
  fireEvent.changeText(screen.getByTestId('field-email'), ` ${EMAIL} `);
  fireEvent.changeText(screen.getByTestId('field-password'), password);
}

function tickAge() {
  fireEvent.press(screen.getByRole('checkbox', { name: AGE_CONFIRM_LABEL }));
}

function chooseMethod(name: 'Locate me' | 'Address' | 'Skip') {
  fireEvent.press(screen.getByRole('tab', { name }));
}

function submit() {
  fireEvent.press(screen.getByRole('button', { name: 'Create account' }));
}

async function signUpWithSkip(routes: Record<string, MockRoute>) {
  const fetchMock = mockApi(routes);

  renderWithProviders(<SignUpScreen />);
  fillPerson();
  chooseMethod('Skip');
  tickAge();
  submit();

  return fetchMock;
}

describe('SignUpScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCanGoBack.mockReturnValue(true);
  });

  test('offers the three location methods with current location first', () => {
    renderWithProviders(<SignUpScreen />);

    expect(screen.getAllByRole('tab')).toHaveLength(3);
    expect(screen.getByRole('tab', { name: 'Locate me' })).toBeSelected();
    expect(
      screen.getByRole('checkbox', { name: AGE_CONFIRM_LABEL }),
    ).not.toBeChecked();
  });

  test('sends the exact body for a skipped location', async () => {
    const fetchMock = await signUpWithSkip({
      'POST /auth/register': jsonResponse(registeredBody(), 201),
    });

    expect(await screen.findByTestId('sign-up-check-email')).toBeTruthy();
    expect(getRequestBody(registerCalls(fetchMock)[0][1])).toEqual({
      email: EMAIL,
      first_name: 'Sam',
      last_name: 'Sample',
      password: PASSWORD,
      age_confirm: true,
      location_method: 'skip',
    });
  });

  test('sends the exact body for an address', async () => {
    const fetchMock = mockApi({
      'POST /auth/register': jsonResponse(
        registeredBody({ location_method: 'address' }),
        201,
      ),
    });

    renderWithProviders(<SignUpScreen />);
    fillPerson();
    chooseMethod('Address');
    expect(screen.getByTestId('field-country').props.value).toBe('USA');
    fireEvent.changeText(screen.getByTestId('field-street'), '1 Example St');
    fireEvent.changeText(screen.getByTestId('field-city'), 'Sampletown');
    fireEvent.changeText(screen.getByTestId('field-state'), 'MI');
    fireEvent.changeText(screen.getByTestId('field-zip_code'), ' 48100 ');
    tickAge();
    submit();

    expect(await screen.findByTestId('sign-up-check-email')).toBeTruthy();
    expect(screen.queryByTestId('sign-up-location-hint')).toBeNull();
    expect(getRequestBody(registerCalls(fetchMock)[0][1])).toEqual({
      email: EMAIL,
      first_name: 'Sam',
      last_name: 'Sample',
      password: PASSWORD,
      age_confirm: true,
      location_method: 'address',
      street: '1 Example St',
      city: 'Sampletown',
      state: 'MI',
      zip_code: '48100',
      country: 'USA',
    });
  });

  test('sends the device coordinates once located', async () => {
    jest.mocked(Location.getCurrentPositionAsync).mockResolvedValueOnce({
      coords: { latitude: 12.5, longitude: -45.25 },
    } as Location.LocationObject);
    const fetchMock = mockApi({
      'POST /auth/register': jsonResponse(
        registeredBody({ location_method: 'coordinates' }),
        201,
      ),
    });

    renderWithProviders(<SignUpScreen />);
    fillPerson();
    fireEvent.press(
      screen.getByRole('button', { name: 'Use my current location' }),
    );
    expect(await screen.findByTestId('location-device-located')).toBeTruthy();
    tickAge();
    submit();

    expect(await screen.findByTestId('sign-up-check-email')).toBeTruthy();
    expect(getRequestBody(registerCalls(fetchMock)[0][1])).toEqual({
      email: EMAIL,
      first_name: 'Sam',
      last_name: 'Sample',
      password: PASSWORD,
      age_confirm: true,
      location_method: 'coordinates',
      latitude: 12.5,
      longitude: -45.25,
    });
  });

  test('flags blank fields, the unticked box and an unlocated device without a request', () => {
    const fetchMock = mockApi({});

    renderWithProviders(<SignUpScreen />);
    submit();

    expect(screen.getByTestId('field-error-first_name')).toHaveTextContent(
      'Enter your first name',
    );
    expect(screen.getByTestId('field-error-last_name')).toHaveTextContent(
      'Enter your last name',
    );
    expect(screen.getByTestId('field-error-email')).toHaveTextContent(
      'Enter your email',
    );
    expect(screen.getByTestId('field-error-password')).toHaveTextContent(
      'Choose a password',
    );
    expect(screen.getByTestId('field-error-age_confirm')).toHaveTextContent(
      AGE_MESSAGE,
    );
    expect(screen.getByTestId('field-error-latitude')).toHaveTextContent(
      'Use your current location, or choose another option above.',
    );
    expect(screen.getByTestId('sign-up-client-error')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('flags a short password and blank address fields without a request', () => {
    const fetchMock = mockApi({});

    renderWithProviders(<SignUpScreen />);
    fillPerson({ password: 'short' });
    chooseMethod('Address');
    tickAge();
    submit();

    expect(screen.getByTestId('field-error-password')).toHaveTextContent(
      'Use at least 8 characters',
    );
    expect(screen.getByTestId('field-error-street')).toHaveTextContent(
      'Required',
    );
    expect(screen.queryByTestId('field-error-country')).toBeNull();
    expect(screen.queryByTestId('field-error-age_confirm')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.changeText(screen.getByTestId('field-password'), PASSWORD);
    expect(screen.queryByTestId('field-error-password')).toBeNull();
    expect(screen.getByTestId('field-error-street')).toBeTruthy();
  });

  test('shows 422 reasons beside their fields', async () => {
    await signUpWithSkip({
      'POST /auth/register': errorResponse(
        422,
        'VALIDATION_ERROR',
        'Invalid input.',
        {
          first_name: ['Please enter a real first name.'],
          email: ['Not a valid email address.'],
          age_confirm: [AGE_MESSAGE],
        },
      ),
    });

    expect(
      await screen.findByTestId('field-error-first_name'),
    ).toHaveTextContent('Please enter a real first name.');
    expect(screen.getByTestId('field-error-email')).toHaveTextContent(
      'Not a valid email address.',
    );
    expect(screen.getByTestId('field-error-age_confirm')).toHaveTextContent(
      AGE_MESSAGE,
    );
    expect(screen.queryByTestId('sign-up-error')).toBeNull();
  });

  test('shows a 422 for a field the form lacks in the error card', async () => {
    await signUpWithSkip({
      'POST /auth/register': errorResponse(
        422,
        'VALIDATION_ERROR',
        'Invalid input.',
        { _schema: ['Something about the request was off.'] },
      ),
    });

    const card = await screen.findByTestId('sign-up-error');

    expect(card).toHaveTextContent(/Something about the request was off\./);
  });

  test('offers to resend for an unconfirmed existing account', async () => {
    const fetchMock = await signUpWithSkip({
      'POST /auth/register': errorResponse(
        409,
        'CONFLICT',
        'An account with this email already exists.',
        { email_status: 'unconfirmed' },
      ),
      'POST /auth/resend-confirmation': { message: RESEND_MESSAGE },
    });

    const card = await screen.findByTestId('sign-up-unconfirmed');

    expect(within(card).getByText('You already signed up')).toBeTruthy();
    expect(screen.queryByTestId('sign-up-error')).toBeNull();

    fireEvent.press(
      within(card).getByRole('button', { name: 'Resend confirmation email' }),
    );

    expect(await screen.findByText(RESEND_MESSAGE)).toBeTruthy();
    const resendCall = fetchMock.mock.calls.find(
      ([path]) => path === '/auth/resend-confirmation',
    );
    expect(getRequestBody(resendCall?.[1])).toEqual({ email: EMAIL });
  });

  test('links a confirmed existing account to sign in and password reset', async () => {
    await signUpWithSkip({
      'POST /auth/register': errorResponse(
        409,
        'CONFLICT',
        'An account with this email already exists.',
        { email_status: 'confirmed' },
      ),
    });

    const card = await screen.findByTestId('sign-up-existing');

    expect(within(card).getByText('You already have an account')).toBeTruthy();

    fireEvent.press(within(card).getByRole('button', { name: 'Sign in' }));
    expect(mockDismissTo).toHaveBeenCalledWith({
      pathname: '/sign-in',
      params: { email: EMAIL },
    });

    fireEvent.press(
      within(card).getByRole('button', { name: 'Forgot password?' }),
    );
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/forgot-password',
      params: { email: EMAIL },
    });
  });

  test('shows the recovery copy on a 429', async () => {
    await signUpWithSkip({
      'POST /auth/register': errorResponse(
        429,
        'RATE_LIMIT_EXCEEDED',
        'Too many requests.',
      ),
    });

    const card = await screen.findByTestId('sign-up-error');

    expect(within(card).getByText('Slow down')).toBeTruthy();
    expect(
      within(card).getByText(
        "You've asked for this email too many times. Try again in an hour.",
      ),
    ).toBeTruthy();
  });

  test('shows the check-your-email state with the skip hint, resend, and sign in', async () => {
    const fetchMock = await signUpWithSkip({
      'POST /auth/register': jsonResponse(registeredBody(), 201),
      'POST /auth/resend-confirmation': { message: RESEND_MESSAGE },
    });

    const card = await screen.findByTestId('sign-up-check-email');

    expect(within(card).getByText('Check your email')).toBeTruthy();
    expect(within(card).getByText(EMAIL)).toBeTruthy();
    expect(
      within(card).getByText(/opens the Meutch website in your browser/),
    ).toBeTruthy();
    expect(within(card).queryByText(/meutch\.com/)).toBeNull();
    expect(
      within(screen.getByTestId('sign-up-location-hint')).getByText(
        LOCATION_LATER_HINTS.skip,
      ),
    ).toBeTruthy();
    expect(screen.queryByTestId('field-email')).toBeNull();

    fireEvent.press(
      within(card).getByRole('button', { name: 'Resend confirmation email' }),
    );
    expect(await screen.findByText(RESEND_MESSAGE)).toBeTruthy();
    const resendCall = fetchMock.mock.calls.find(
      ([path]) => path === '/auth/resend-confirmation',
    );
    expect(getRequestBody(resendCall?.[1])).toEqual({ email: EMAIL });

    fireEvent.press(
      within(card).getByRole('button', { name: 'Go to sign in' }),
    );
    expect(mockDismissTo).toHaveBeenCalledWith({
      pathname: '/sign-in',
      params: { email: EMAIL },
    });
  });

  test('shows the resend failure copy', async () => {
    await signUpWithSkip({
      'POST /auth/register': jsonResponse(registeredBody(), 201),
      'POST /auth/resend-confirmation': errorResponse(
        429,
        'RATE_LIMIT_EXCEEDED',
        'Too many requests.',
      ),
    });

    fireEvent.press(
      await screen.findByRole('button', { name: 'Resend confirmation email' }),
    );

    expect(await screen.findByTestId('sign-up-resend-error')).toHaveTextContent(
      "You've asked for this email too many times. Try again in an hour.",
    );
  });

  test('hints at setting a location later when geocoding failed', async () => {
    jest.mocked(apiFetch).mockImplementation(
      mockApiFetch({
        'POST /auth/register': jsonResponse(
          registeredBody({
            location_method: 'address',
            geocoding_failed: true,
            email_confirmation_sent: false,
          }),
          201,
        ),
      }),
    );

    renderWithProviders(<SignUpScreen />);
    fillPerson();
    chooseMethod('Address');
    fireEvent.changeText(screen.getByTestId('field-street'), '1 Example St');
    fireEvent.changeText(screen.getByTestId('field-city'), 'Sampletown');
    fireEvent.changeText(screen.getByTestId('field-state'), 'MI');
    fireEvent.changeText(screen.getByTestId('field-zip_code'), '48100');
    tickAge();
    submit();

    expect(
      within(await screen.findByTestId('sign-up-location-hint')).getByText(
        LOCATION_LATER_HINTS.geocodingFailed,
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(/couldn't send the confirmation email/),
    ).toBeTruthy();
  });

  test('opens the Terms page on the website', () => {
    renderWithProviders(<SignUpScreen />);

    fireEvent.press(screen.getByRole('link', { name: /Terms and conditions/ }));

    expect(openExternalUrl).toHaveBeenCalledWith(
      'https://meutch.example.com/terms',
    );
  });

  test('toggles the checkbox and the password visibility', () => {
    renderWithProviders(<SignUpScreen />);

    tickAge();
    expect(
      screen.getByRole('checkbox', { name: AGE_CONFIRM_LABEL }),
    ).toBeChecked();

    expect(screen.getByTestId('field-password').props.secureTextEntry).toBe(
      true,
    );
    fireEvent.press(screen.getByRole('button', { name: 'Show password' }));
    expect(screen.getByTestId('field-password').props.secureTextEntry).toBe(
      false,
    );
    expect(screen.getByRole('button', { name: 'Hide password' })).toBeTruthy();
  });

  test('asks before discarding a filled-in form', () => {
    renderWithProviders(<SignUpScreen />);

    fireEvent.changeText(screen.getByTestId('field-first_name'), 'Sam');

    const event: LeaveEvent = {
      preventDefault: jest.fn(),
      data: { action: { type: 'GO_BACK' } },
    };
    act(() => mockListeners.beforeRemove(event));

    expect(event.preventDefault).toHaveBeenCalled();
    expect(screen.getByText('Discard sign up?')).toBeOnTheScreen();
  });

  test('leaves an untouched form without asking', () => {
    renderWithProviders(<SignUpScreen />);

    const event: LeaveEvent = {
      preventDefault: jest.fn(),
      data: { action: { type: 'GO_BACK' } },
    };
    act(() => mockListeners.beforeRemove(event));

    expect(event.preventDefault).not.toHaveBeenCalled();

    fireEvent.press(
      screen.getByRole('button', { name: 'Already have an account? Sign in' }),
    );
    expect(mockBack).toHaveBeenCalled();
  });

  test('does not guard the check-your-email state', async () => {
    await signUpWithSkip({
      'POST /auth/register': jsonResponse(registeredBody(), 201),
    });
    await screen.findByTestId('sign-up-check-email');

    const event: LeaveEvent = {
      preventDefault: jest.fn(),
      data: { action: { type: 'GO_BACK' } },
    };
    act(() => mockListeners.beforeRemove(event));

    expect(event.preventDefault).not.toHaveBeenCalled();
  });
});
