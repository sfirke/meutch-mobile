import {
  focusManager,
  MutationObserver,
  onlineManager,
  QueryClient,
  QueryObserver,
  useQueryClient,
} from '@tanstack/react-query';
import { act, render, waitFor } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';

import { ApiError, RequestTimeoutError } from '../../lib/api';
import { SessionExpiredError, SessionRequiredError } from '../../lib/session';
import { useSession } from '../../session/SessionProvider';
import {
  createQueryClient,
  QueryProvider,
  shouldRetryQuery,
} from '../QueryProvider';

jest.mock('../../session/SessionProvider', () => ({ useSession: jest.fn() }));

const mockedUseSession = jest.mocked(useSession);

const fakeUser = {
  id: 'fake-user-1',
  email: 'fake.member@example.com',
  email_confirmed: true,
  first_name: 'Fake',
  last_name: 'Member',
  full_name: 'Fake Member',
  profile_image_url: null,
};

function buildSession(
  overrides: Partial<ReturnType<typeof useSession>>,
): ReturnType<typeof useSession> {
  return {
    authenticatedApiFetch: jest.fn(),
    discardSession: jest.fn(),
    errorCode: null,
    errorMessage: null,
    notice: null,
    refreshUser: jest.fn(),
    signIn: jest.fn(),
    signOut: jest.fn(),
    status: 'signed-out',
    user: null,
    ...overrides,
  };
}

function ClientProbe({
  onClient,
}: {
  onClient: (client: QueryClient) => void;
}) {
  const client = useQueryClient();

  onClient(client);

  return null;
}

describe('shouldRetryQuery', () => {
  test('never retries SessionExpiredError', () => {
    expect(shouldRetryQuery(0, new SessionExpiredError())).toBe(false);
  });

  test('never retries SessionRequiredError', () => {
    expect(shouldRetryQuery(0, new SessionRequiredError())).toBe(false);
  });

  test('never retries a RequestTimeoutError', () => {
    expect(shouldRetryQuery(0, new RequestTimeoutError())).toBe(false);
  });

  test('never retries a 4xx ApiError', () => {
    const error = new ApiError({
      code: 'NOT_FOUND',
      message: 'Not found.',
      status: 404,
    });

    expect(shouldRetryQuery(0, error)).toBe(false);
  });

  test('retries a 5xx ApiError up to the max attempts', () => {
    const error = new ApiError({
      code: 'SERVER_ERROR',
      message: 'Server error.',
      status: 500,
    });

    expect(shouldRetryQuery(0, error)).toBe(true);
    expect(shouldRetryQuery(1, error)).toBe(true);
    expect(shouldRetryQuery(2, error)).toBe(false);
  });

  test('retries a plain network error up to the max attempts', () => {
    const error = new Error('Network request failed');

    expect(shouldRetryQuery(0, error)).toBe(true);
    expect(shouldRetryQuery(1, error)).toBe(true);
    expect(shouldRetryQuery(2, error)).toBe(false);
  });
});

describe('createQueryClient', () => {
  describe('offline', () => {
    beforeEach(() => onlineManager.setOnline(false));
    afterEach(() => {
      onlineManager.setOnline(true);
    });

    test('does not retry a read', () => {
      expect(shouldRetryQuery(0, new Error('fetch failed'))).toBe(false);
    });

    test('a write fails at once and is not sent on reconnecting', async () => {
      const client = createQueryClient();
      const mutationFn = jest.fn().mockRejectedValue(new Error('fetch failed'));
      client.mount();

      await expect(
        new MutationObserver(client, { mutationFn, gcTime: 0 }).mutate(
          undefined,
        ),
      ).rejects.toThrow('fetch failed');
      onlineManager.setOnline(true);
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(mutationFn).toHaveBeenCalledTimes(1);
      client.unmount();
      client.clear();
    });

    test('a first load fails visibly, then loads on reconnecting', async () => {
      const client = createQueryClient();
      const queryFn = jest
        .fn()
        .mockRejectedValueOnce(new Error('fetch failed'))
        .mockResolvedValue('loaded');
      const observer = new QueryObserver(client, {
        queryKey: ['first-load'],
        queryFn,
      });
      const unsubscribe = observer.subscribe(() => {});
      client.mount();

      await waitFor(() =>
        expect(observer.getCurrentResult().isError).toBe(true),
      );
      onlineManager.setOnline(true);
      await waitFor(() =>
        expect(observer.getCurrentResult().data).toBe('loaded'),
      );

      unsubscribe();
      client.unmount();
      client.clear();
    });
  });

  test('wires the shared retry predicate as the default', () => {
    const client = createQueryClient();

    expect(client.getDefaultOptions().queries?.retry).toBe(shouldRetryQuery);
  });
});

describe('<QueryProvider />', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  test('creates the QueryClient once and keeps it stable across re-renders', () => {
    mockedUseSession.mockReturnValue(
      buildSession({ status: 'signed-in', user: fakeUser }),
    );

    const clients: QueryClient[] = [];
    const { rerender } = render(
      <QueryProvider>
        <ClientProbe onClient={(client) => clients.push(client)} />
      </QueryProvider>,
    );

    rerender(
      <QueryProvider>
        <ClientProbe onClient={(client) => clients.push(client)} />
      </QueryProvider>,
    );

    expect(clients).toHaveLength(2);
    expect(clients[0]).toBe(clients[1]);
  });

  test('reports the app foregrounding to the focus manager', () => {
    let onChange: (state: AppStateStatus) => void = () => {};
    const remove = jest.fn();

    jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((_type, listener) => {
        onChange = listener;
        return { remove };
      });
    const setFocusedSpy = jest.spyOn(focusManager, 'setFocused');

    mockedUseSession.mockReturnValue(
      buildSession({ status: 'signed-in', user: fakeUser }),
    );

    const { unmount } = render(
      <QueryProvider>
        <ClientProbe onClient={() => {}} />
      </QueryProvider>,
    );

    act(() => {
      onChange('background');
    });
    expect(setFocusedSpy).toHaveBeenLastCalledWith(false);

    act(() => {
      onChange('active');
    });
    expect(setFocusedSpy).toHaveBeenLastCalledWith(true);

    unmount();
    // The focus listener and the connection monitor's.
    expect(remove).toHaveBeenCalledTimes(2);
  });

  test('reconnecting replaces a read left hanging by the dropped connection', async () => {
    mockedUseSession.mockReturnValue(
      buildSession({ status: 'signed-in', user: fakeUser }),
    );
    const clients: QueryClient[] = [];
    const { unmount } = render(
      <QueryProvider>
        <ClientProbe onClient={(next) => clients.push(next)} />
      </QueryProvider>,
    );
    const queryFn = jest
      .fn()
      .mockReturnValueOnce(new Promise(() => {}))
      .mockResolvedValue('loaded');
    const observer = new QueryObserver(clients[0], {
      queryKey: ['hanging'],
      queryFn,
    });
    const unsubscribe = observer.subscribe(() => {});

    act(() => onlineManager.setOnline(false));
    act(() => onlineManager.setOnline(true));
    await waitFor(() =>
      expect(observer.getCurrentResult().data).toBe('loaded'),
    );

    expect(queryFn).toHaveBeenCalledTimes(2);
    unsubscribe();
    unmount();
    clients[0].clear();
  });

  test('does not clear the cache on the first sign-in', () => {
    const clearSpy = jest.spyOn(QueryClient.prototype, 'clear');

    mockedUseSession.mockReturnValue(buildSession({ status: 'restoring' }));

    const { rerender } = render(
      <QueryProvider>
        <ClientProbe onClient={() => {}} />
      </QueryProvider>,
    );

    mockedUseSession.mockReturnValue(
      buildSession({ status: 'signed-in', user: fakeUser }),
    );
    rerender(
      <QueryProvider>
        <ClientProbe onClient={() => {}} />
      </QueryProvider>,
    );

    expect(clearSpy).not.toHaveBeenCalled();
  });

  test('clears the cache when the session signs out', () => {
    const clearSpy = jest.spyOn(QueryClient.prototype, 'clear');

    mockedUseSession.mockReturnValue(
      buildSession({ status: 'signed-in', user: fakeUser }),
    );

    const { rerender } = render(
      <QueryProvider>
        <ClientProbe onClient={() => {}} />
      </QueryProvider>,
    );

    expect(clearSpy).not.toHaveBeenCalled();

    mockedUseSession.mockReturnValue(
      buildSession({ status: 'signed-out', user: null }),
    );
    rerender(
      <QueryProvider>
        <ClientProbe onClient={() => {}} />
      </QueryProvider>,
    );

    expect(clearSpy).toHaveBeenCalledTimes(1);
  });

  test('clears the cache when a different user takes over the session', () => {
    const clearSpy = jest.spyOn(QueryClient.prototype, 'clear');

    mockedUseSession.mockReturnValue(
      buildSession({ status: 'signed-in', user: fakeUser }),
    );

    const { rerender } = render(
      <QueryProvider>
        <ClientProbe onClient={() => {}} />
      </QueryProvider>,
    );

    mockedUseSession.mockReturnValue(
      buildSession({
        status: 'signed-in',
        user: { ...fakeUser, id: 'fake-user-2' },
      }),
    );
    rerender(
      <QueryProvider>
        <ClientProbe onClient={() => {}} />
      </QueryProvider>,
    );

    expect(clearSpy).toHaveBeenCalledTimes(1);
  });
});
