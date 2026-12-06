import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { type ReactNode } from 'react';

import { apiFetch, isApiError } from '../../lib/api';
import { readRegistrationEmailStatus } from '../../lib/registration';
import {
  createTestQueryClient,
  getRequestBody,
  jsonResponse,
  mockApiFetch,
} from '../../test-utils/renderWithProviders';
import { useRegisterMutation } from '../useRegisterMutation';

jest.mock('../../lib/api', () => ({
  ...jest.requireActual('../../lib/api'),
  apiFetch: jest.fn(),
}));

const PAYLOAD = {
  email: 'new.member@example.com',
  first_name: 'Ada',
  last_name: 'Lovelace',
  password: 'correct horse',
  age_confirm: true,
  location_method: 'coordinates',
  latitude: 42.28,
  longitude: -83.74,
} as const;

function renderMutation() {
  const queryClient = createTestQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );

  return renderHook(() => useRegisterMutation(), { wrapper });
}

describe('useRegisterMutation', () => {
  test('posts the sign-up on the bare apiFetch without a session', async () => {
    const fetchMock = mockApiFetch({
      'POST /auth/register': () =>
        jsonResponse(
          {
            user: {
              id: '6f1c1f0e-8d0a-4c6b-9a43-2b1f4f0c9a11',
              email: 'new.member@example.com',
              email_confirmed: false,
              first_name: 'Ada',
              last_name: 'Lovelace',
              full_name: 'Ada Lovelace',
              profile_image_url: null,
            },
            email_confirmation_sent: true,
            location_method: 'coordinates',
            geocoding_failed: false,
          },
          201,
        ),
    });
    jest.mocked(apiFetch).mockImplementation(fetchMock);

    const { result } = renderMutation();

    act(() => {
      result.current.mutate(PAYLOAD);
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(result.current.data).toMatchObject({
      email_confirmation_sent: true,
      location_method: 'coordinates',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [path, init] = fetchMock.mock.calls[0];
    expect(path).toBe('/auth/register');
    expect(new Headers(init?.headers).has('Authorization')).toBe(false);
    expect(getRequestBody(init)).toEqual(PAYLOAD);
  });

  test('surfaces a duplicate-email conflict', async () => {
    jest.mocked(apiFetch).mockImplementation(
      mockApiFetch({
        'POST /auth/register': () =>
          jsonResponse(
            {
              error: {
                code: 'CONFLICT',
                message: 'Email already registered.',
                details: { email_status: 'unconfirmed' },
              },
            },
            409,
          ),
      }),
    );

    const { result } = renderMutation();

    act(() => {
      result.current.mutate(PAYLOAD);
    });

    await waitFor(() => expect(result.current.isError).toBe(true));

    const { error } = result.current;
    expect(isApiError(error) && error.code).toBe('CONFLICT');
    expect(readRegistrationEmailStatus(error)).toBe('unconfirmed');
  });
});
