import { act, render, screen, waitFor } from '@testing-library/react-native';
import { useEffect } from 'react';
import { Text } from 'react-native';

import { ApiError } from '../../lib/api';
import {
  sessionClient,
  SessionExpiredError,
  SessionRequiredError,
  type AuthenticatedUser,
} from '../../lib/session';
import { SessionProvider, useSession } from '../SessionProvider';

jest.mock('../../lib/session', () => {
  class SessionExpiredError extends Error {
    constructor() {
      super('Your session has expired. Please sign in again.');
    }
  }
  class SessionRequiredError extends Error {}

  return {
    SessionExpiredError,
    SessionRequiredError,
    sessionClient: {
      authenticatedApiFetch: jest.fn(),
      discardSession: jest.fn(),
      getCurrentUser: jest.fn(() => null),
      login: jest.fn(),
      logout: jest.fn(),
      refreshUser: jest.fn(),
      restoreSession: jest.fn(),
      subscribe: jest.fn(() => () => {}),
    },
  };
});

const mockedClient = jest.mocked(sessionClient);

const member: AuthenticatedUser = {
  id: 'user-1',
  email: 'member@example.com',
  email_confirmed: true,
  first_name: 'Test',
  last_name: 'Member',
  full_name: 'Test Member',
  profile_image_url: null,
};

const latest: { session: ReturnType<typeof useSession> | null } = {
  session: null,
};

function Consumer() {
  const session = useSession();

  useEffect(() => {
    latest.session = session;
  });

  return (
    <Text testID="state">
      {JSON.stringify({
        errorCode: session.errorCode,
        errorMessage: session.errorMessage,
        notice: session.notice,
        status: session.status,
        user: session.user?.id ?? null,
      })}
    </Text>
  );
}

function readState() {
  return JSON.parse(String(screen.getByTestId('state').props.children));
}

async function renderProvider(restoredUser: AuthenticatedUser | null) {
  mockedClient.restoreSession.mockResolvedValueOnce(restoredUser);
  render(
    <SessionProvider>
      <Consumer />
    </SessionProvider>,
  );
  await waitFor(() =>
    expect(readState().status).toBe(restoredUser ? 'signed-in' : 'signed-out'),
  );
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('SessionProvider', () => {
  test('exposes the error code from a failed sign-in', async () => {
    await renderProvider(null);

    mockedClient.login.mockRejectedValueOnce(
      new ApiError({
        code: 'FORBIDDEN',
        message: 'Please confirm your email address.',
        status: 403,
      }),
    );

    await act(async () => {
      await latest.session!.signIn('member@example.com', 'not-a-real-password');
    });

    expect(readState()).toMatchObject({
      errorCode: 'FORBIDDEN',
      errorMessage: 'Please confirm your email address.',
      status: 'signed-out',
    });
  });

  test('discardSession signs out locally and sets the notice', async () => {
    await renderProvider(member);

    await act(async () => {
      await latest.session!.discardSession('Your account has been deleted.');
    });

    expect(mockedClient.discardSession).toHaveBeenCalledTimes(1);
    expect(mockedClient.logout).not.toHaveBeenCalled();
    expect(readState()).toEqual({
      errorCode: null,
      errorMessage: null,
      notice: 'Your account has been deleted.',
      status: 'signed-out',
      user: null,
    });
  });

  test('signIn clears the notice and a previous error code', async () => {
    await renderProvider(member);

    await act(async () => {
      await latest.session!.discardSession('Your account has been deleted.');
    });

    mockedClient.login.mockRejectedValueOnce(
      new ApiError({ code: 'FORBIDDEN', message: 'Forbidden.', status: 403 }),
    );
    await act(async () => {
      await latest.session!.signIn('member@example.com', 'not-a-real-password');
    });

    expect(readState()).toMatchObject({ errorCode: 'FORBIDDEN', notice: null });

    mockedClient.login.mockResolvedValueOnce(member);
    await act(async () => {
      await latest.session!.signIn('member@example.com', 'not-a-real-password');
    });

    expect(readState()).toEqual({
      errorCode: null,
      errorMessage: null,
      notice: null,
      status: 'signed-in',
      user: 'user-1',
    });
  });

  function listener() {
    return mockedClient.subscribe.mock.calls[0][0];
  }

  test('opens from the stored session before the launch check answers', async () => {
    let finishCheck = (_user: AuthenticatedUser) => {};
    mockedClient.refreshUser.mockReturnValueOnce(
      new Promise((resolve) => {
        finishCheck = resolve;
      }),
    );

    await renderProvider(member);

    expect(mockedClient.refreshUser).toHaveBeenCalledTimes(1);
    expect(readState()).toMatchObject({ status: 'signed-in', user: 'user-1' });

    await act(async () => finishCheck(member));
  });

  test('skips the launch check when nobody is signed in', async () => {
    await renderProvider(null);

    expect(mockedClient.refreshUser).not.toHaveBeenCalled();
  });

  test('a rejected launch check signs out with the expired message', async () => {
    mockedClient.refreshUser.mockImplementationOnce(async () => {
      listener()(null);
      throw new SessionExpiredError();
    });

    mockedClient.restoreSession.mockResolvedValueOnce(member);
    render(
      <SessionProvider>
        <Consumer />
      </SessionProvider>,
    );

    await waitFor(() =>
      expect(readState()).toMatchObject({
        errorMessage: 'Your session has expired. Please sign in again.',
        status: 'signed-out',
      }),
    );
  });

  test('a launch check that cannot reach the server changes nothing', async () => {
    mockedClient.refreshUser.mockRejectedValueOnce(new Error('fetch failed'));

    await renderProvider(member);
    await act(async () => {});

    expect(readState()).toMatchObject({
      errorMessage: null,
      status: 'signed-in',
    });
  });

  test('a launch check landing during sign-out does not sign back in', async () => {
    let finishLogout = () => {};
    mockedClient.logout.mockReturnValueOnce(
      new Promise((resolve) => {
        finishLogout = resolve;
      }),
    );
    await renderProvider(member);

    let signOut = Promise.resolve();
    act(() => {
      signOut = latest.session!.signOut();
    });
    act(() => listener()(member));
    expect(readState().status).toBe('signing-out');

    await act(async () => {
      finishLogout();
      await signOut;
    });
    expect(readState().status).toBe('signed-out');
  });

  test('a late profile refresh leaves a newer sign-in alone', async () => {
    await renderProvider(member);
    mockedClient.refreshUser.mockRejectedValueOnce(new SessionRequiredError());
    mockedClient.getCurrentUser.mockReturnValueOnce({
      ...member,
      id: 'user-2',
    });

    await act(async () => {
      await latest.session!.refreshUser();
    });

    expect(readState()).toMatchObject({
      errorMessage: null,
      status: 'signed-in',
      user: 'user-2',
    });
  });
});
