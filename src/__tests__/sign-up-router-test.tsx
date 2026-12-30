import type { PropsWithChildren } from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';

import { apiFetch } from '../lib/api';
import { useSession } from '../session/SessionProvider';
import MockFontAwesome6 from '../test-utils/mockFontAwesome6';
import {
  buildSessionValue,
  jsonResponse,
  mockApiFetch,
} from '../test-utils/renderWithProviders';

jest.mock('../lib/api', () => ({
  ...jest.requireActual('../lib/api'),
  apiFetch: jest.fn(),
}));

jest.mock('expo-splash-screen', () => ({
  hideAsync: jest.fn(() => Promise.resolve()),
  preventAutoHideAsync: jest.fn(() => Promise.resolve(true)),
}));

jest.mock('../session/SessionProvider', () => ({
  SessionProvider: ({ children }: PropsWithChildren) => children,
  useSession: jest.fn(),
}));

jest.mock('@expo/vector-icons/FontAwesome6', () => MockFontAwesome6);

const EMAIL = 'new.member@example.com';

async function openSignUp() {
  const router = renderRouter('app', { initialUrl: '/sign-in' });

  expect(await screen.findByText('Borrow more, buy less.')).toBeTruthy();
  fireEvent.press(
    screen.getByRole('button', { name: 'New to Meutch? Create an account' }),
  );
  expect(await screen.findByText('Create your account')).toBeTruthy();
  expect(router.getPathname()).toBe('/sign-up');

  return router;
}

describe('sign up routing', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .mocked(useSession)
      .mockReturnValue(buildSessionValue({ status: 'signed-out', user: null }));
  });

  test('sign in prefills the email from its route param', async () => {
    renderRouter('app', {
      initialUrl: `/sign-in?email=${encodeURIComponent(EMAIL)}`,
    });

    expect(await screen.findByText('Borrow more, buy less.')).toBeTruthy();
    expect(screen.getByPlaceholderText('Email').props.value).toBe(EMAIL);
  });

  test('sign in links to sign up and back', async () => {
    const { getPathname } = await openSignUp();

    fireEvent.press(
      screen.getByRole('button', { name: 'Already have an account? Sign in' }),
    );

    await waitFor(() => expect(getPathname()).toBe('/sign-in'));
    expect(screen.getByText('Borrow more, buy less.')).toBeTruthy();
  });

  test('an existing account returns to sign in with the email prefilled', async () => {
    jest.mocked(apiFetch).mockImplementation(
      mockApiFetch({
        'POST /auth/register': jsonResponse(
          {
            error: {
              code: 'CONFLICT',
              message: 'An account with this email already exists.',
              details: { email_status: 'confirmed' },
            },
          },
          409,
        ),
      }),
    );
    const { getPathname } = await openSignUp();

    fireEvent.changeText(screen.getByTestId('field-first_name'), 'Sam');
    fireEvent.changeText(screen.getByTestId('field-last_name'), 'Sample');
    fireEvent.changeText(screen.getByTestId('field-email'), EMAIL);
    fireEvent.changeText(
      screen.getByTestId('field-password'),
      'not-a-real-password',
    );
    fireEvent.press(screen.getByRole('tab', { name: 'Skip' }));
    fireEvent.press(
      screen.getByRole('checkbox', {
        name: 'I confirm I am at least 13 years old',
      }),
    );
    fireEvent.press(screen.getByRole('button', { name: 'Create account' }));

    fireEvent.press(await screen.findByRole('button', { name: 'Sign in' }));

    await waitFor(() => expect(getPathname()).toBe('/sign-in'));
    expect(screen.getByPlaceholderText('Email').props.value).toBe(EMAIL);
    expect(screen.queryByText('Create your account')).toBeNull();
  });
});
