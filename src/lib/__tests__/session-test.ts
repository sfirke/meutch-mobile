import {
  createSessionClient,
  LOGOUT_TIMEOUT_MS,
  SessionExpiredError,
  SessionRequiredError,
  type TokenBundle,
} from '../session';
import { createApiFetch, type ApiFetch } from '../api';
import type { SessionStorage } from '../sessionStorage';

function createTokenBundle(overrides?: Partial<TokenBundle>): TokenBundle {
  return {
    access_token: 'access-token-1',
    refresh_token: 'refresh-token-1',
    token_type: 'Bearer',
    access_token_expires_at: '2026-05-26T18:30:00+00:00',
    refresh_token_expires_at: '2026-06-25T18:30:00+00:00',
    user: {
      id: '02d79872-e6fb-4f88-bad6-b09fb2f74fd8',
      email: 'tester@example.com',
      email_confirmed: true,
      first_name: 'Tess',
      last_name: 'Ter',
      full_name: 'Tess Ter',
      profile_image_url: null,
    },
    ...overrides,
  };
}

function createMockResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: jest.fn(async () => body),
    clone: jest.fn(() => createMockResponse(body, status)),
  } as unknown as Response;
}

function createMockStorage(initialValue: TokenBundle | null = null): {
  storage: SessionStorage;
  getValue: () => TokenBundle | null;
} {
  let storedSession = initialValue;

  return {
    storage: {
      load: jest.fn(async () => storedSession),
      save: jest.fn(async (session: TokenBundle) => {
        storedSession = session;
      }),
      clear: jest.fn(async () => {
        storedSession = null;
      }),
    },
    getValue: () => storedSession,
  };
}

describe('createSessionClient', () => {
  test('login stores the returned token bundle', async () => {
    const apiFetch = jest.fn() as jest.MockedFunction<ApiFetch>;
    const session = createTokenBundle();
    const { storage, getValue } = createMockStorage();

    apiFetch.mockResolvedValueOnce(createMockResponse(session));

    const client = createSessionClient({ apiFetchImpl: apiFetch, storage });
    const user = await client.login(' tester@example.com ', 'secret123');

    expect(user.email).toBe('tester@example.com');
    expect(getValue()).toEqual(session);
    expect(apiFetch).toHaveBeenCalledWith(
      '/auth/login',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          email: 'tester@example.com',
          password: 'secret123',
        }),
      }),
    );
  });

  test('the launch check refreshes an expired access token and replaces the stored refresh token', async () => {
    const originalSession = createTokenBundle();
    const refreshedSession = createTokenBundle({
      access_token: 'access-token-2',
      refresh_token: 'refresh-token-2',
    });
    const restoredUser = {
      ...refreshedSession.user,
      full_name: 'Tess Tested',
    };
    const apiFetch = jest.fn() as jest.MockedFunction<ApiFetch>;
    const { storage, getValue } = createMockStorage(originalSession);

    apiFetch
      .mockResolvedValueOnce(
        createMockResponse(
          { error: { code: 'TOKEN_EXPIRED', message: 'Expired.' } },
          401,
        ),
      )
      .mockResolvedValueOnce(createMockResponse(refreshedSession))
      .mockResolvedValueOnce(createMockResponse({ user: restoredUser }));

    const client = createSessionClient({ apiFetchImpl: apiFetch, storage });

    await client.restoreSession();
    const user = await client.refreshUser();

    expect(user).toEqual(restoredUser);
    expect(getValue()).toEqual({ ...refreshedSession, user: restoredUser });
    expect(apiFetch).toHaveBeenNthCalledWith(
      1,
      '/auth/me',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer access-token-1',
        }),
      }),
    );
    expect(apiFetch).toHaveBeenNthCalledWith(
      2,
      '/auth/refresh',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer refresh-token-1',
        }),
      }),
    );
    expect(apiFetch).toHaveBeenNthCalledWith(
      3,
      '/auth/me',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer access-token-2',
        }),
      }),
    );
  });

  test('authenticatedApiFetch refreshes once and retries with the rotated access token', async () => {
    const originalSession = createTokenBundle();
    const refreshedSession = createTokenBundle({
      access_token: 'access-token-2',
      refresh_token: 'refresh-token-2',
    });
    const feedResponse = createMockResponse({ items: [] });
    const apiFetch = jest.fn() as jest.MockedFunction<ApiFetch>;
    const { storage } = createMockStorage();

    apiFetch
      .mockResolvedValueOnce(createMockResponse(originalSession))
      .mockResolvedValueOnce(
        createMockResponse(
          { error: { code: 'TOKEN_EXPIRED', message: 'Expired.' } },
          401,
        ),
      )
      .mockResolvedValueOnce(createMockResponse(refreshedSession))
      .mockResolvedValueOnce(feedResponse);

    const client = createSessionClient({ apiFetchImpl: apiFetch, storage });

    await client.login('tester@example.com', 'secret123');

    const response = await client.authenticatedApiFetch('/feed', {
      headers: {
        'X-Debug': '1',
      },
    });

    expect(response).toBe(feedResponse);
    expect(apiFetch).toHaveBeenNthCalledWith(
      2,
      '/feed',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer access-token-1',
          'X-Debug': '1',
        }),
      }),
    );
    expect(apiFetch).toHaveBeenNthCalledWith(
      3,
      '/auth/refresh',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer refresh-token-1',
        }),
      }),
    );
    expect(apiFetch).toHaveBeenNthCalledWith(
      4,
      '/feed',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer access-token-2',
          'X-Debug': '1',
        }),
      }),
    );
  });

  test('concurrent expired requests share a single refresh-token rotation', async () => {
    const originalSession = createTokenBundle();
    const refreshedSession = createTokenBundle({
      access_token: 'access-token-2',
      refresh_token: 'refresh-token-2',
    });
    const { storage } = createMockStorage();
    const apiFetch = jest.fn(async (path: string, init?: RequestInit) => {
      const authorization = (init?.headers as Record<string, string>)
        ?.Authorization;

      if (path === '/auth/login') {
        return createMockResponse(originalSession);
      }

      if (path === '/auth/refresh') {
        return createMockResponse(refreshedSession);
      }

      if (authorization === 'Bearer access-token-1') {
        return createMockResponse(
          { error: { code: 'TOKEN_EXPIRED', message: 'Expired.' } },
          401,
        );
      }

      return createMockResponse({ items: [] });
    }) as jest.MockedFunction<ApiFetch>;

    const client = createSessionClient({ apiFetchImpl: apiFetch, storage });

    await client.login('tester@example.com', 'secret123');

    const responses = await Promise.all([
      client.authenticatedApiFetch('/feed'),
      client.authenticatedApiFetch('/items'),
    ]);

    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    expect(
      apiFetch.mock.calls.filter(([path]) => path === '/auth/refresh'),
    ).toHaveLength(1);
  });

  test('the launch check clears the stored session when refresh token reuse revoked the family', async () => {
    const originalSession = createTokenBundle();
    const apiFetch = jest.fn() as jest.MockedFunction<ApiFetch>;
    const { storage, getValue } = createMockStorage(originalSession);

    apiFetch
      .mockResolvedValueOnce(
        createMockResponse(
          { error: { code: 'TOKEN_EXPIRED', message: 'Expired.' } },
          401,
        ),
      )
      .mockResolvedValueOnce(
        createMockResponse(
          { error: { code: 'TOKEN_REVOKED', message: 'Revoked.' } },
          401,
        ),
      );

    const client = createSessionClient({ apiFetchImpl: apiFetch, storage });

    await client.restoreSession();
    await expect(client.refreshUser()).rejects.toBeInstanceOf(
      SessionExpiredError,
    );

    expect(getValue()).toBeNull();
    expect(client.getCurrentUser()).toBeNull();
  });

  test('logout clears local state even when it must fall back to the refresh token', async () => {
    const session = createTokenBundle();
    const apiFetch = jest.fn() as jest.MockedFunction<ApiFetch>;
    const { storage, getValue } = createMockStorage();

    apiFetch
      .mockResolvedValueOnce(createMockResponse(session))
      .mockResolvedValueOnce(
        createMockResponse(
          { error: { code: 'TOKEN_EXPIRED', message: 'Expired.' } },
          401,
        ),
      )
      .mockResolvedValueOnce(
        createMockResponse({ message: 'You have been logged out.' }),
      );

    const client = createSessionClient({ apiFetchImpl: apiFetch, storage });

    await client.login('tester@example.com', 'secret123');
    await client.logout();

    expect(getValue()).toBeNull();
    expect(client.getCurrentUser()).toBeNull();
    expect(apiFetch).toHaveBeenNthCalledWith(
      2,
      '/auth/logout',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer access-token-1',
        }),
      }),
    );
    expect(apiFetch).toHaveBeenNthCalledWith(
      3,
      '/auth/logout',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer refresh-token-1',
        }),
      }),
    );
  });

  test('discardSession clears the session locally without calling the API', async () => {
    const apiFetch = jest.fn() as jest.MockedFunction<ApiFetch>;
    const { storage, getValue } = createMockStorage(createTokenBundle());
    const listener = jest.fn();

    apiFetch.mockResolvedValueOnce(
      createMockResponse({ user: createTokenBundle().user }),
    );

    const client = createSessionClient({ apiFetchImpl: apiFetch, storage });
    await client.restoreSession();
    apiFetch.mockClear();
    client.subscribe(listener);

    await client.discardSession();

    expect(getValue()).toBeNull();
    expect(storage.clear).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(null);
    expect(client.getCurrentUser()).toBeNull();
    expect(apiFetch).not.toHaveBeenCalled();
    await expect(client.authenticatedApiFetch('/feed')).rejects.toBeInstanceOf(
      SessionRequiredError,
    );
  });

  test('throws when an authenticated request is attempted without a session', async () => {
    const apiFetch = jest.fn() as jest.MockedFunction<ApiFetch>;
    const { storage } = createMockStorage();
    const client = createSessionClient({ apiFetchImpl: apiFetch, storage });

    await expect(client.authenticatedApiFetch('/feed')).rejects.toBeInstanceOf(
      SessionRequiredError,
    );
  });

  const expired = () =>
    createMockResponse(
      { error: { code: 'TOKEN_EXPIRED', message: 'Expired.' } },
      401,
    );

  function createDeferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((settle) => {
      resolve = settle;
    });

    return { promise, resolve };
  }

  test('restore returns the stored member without calling the API', async () => {
    const session = createTokenBundle();
    const apiFetch = jest.fn() as jest.MockedFunction<ApiFetch>;
    const { storage } = createMockStorage(session);
    const client = createSessionClient({ apiFetchImpl: apiFetch, storage });

    await expect(client.restoreSession()).resolves.toEqual(session.user);
    expect(apiFetch).not.toHaveBeenCalled();
  });

  test('restore returns null when nothing is stored', async () => {
    const { storage } = createMockStorage();
    const client = createSessionClient({ apiFetchImpl: jest.fn(), storage });

    await expect(client.restoreSession()).resolves.toBeNull();
  });

  test.each([
    ['a dropped connection', () => Promise.reject(new Error('fetch failed'))],
    ['a server error', async () => createMockResponse({}, 503)],
  ])('the launch check keeps the session after %s', async (_name, respond) => {
    const session = createTokenBundle();
    const { storage, getValue } = createMockStorage(session);
    const client = createSessionClient({
      apiFetchImpl: jest.fn(respond),
      storage,
    });

    await client.restoreSession();
    await expect(client.refreshUser()).rejects.toThrow();

    expect(client.getCurrentUser()).toEqual(session.user);
    expect(getValue()).toEqual(session);
  });

  test('the launch check keeps tokens refreshed while it was in flight', async () => {
    const session = createTokenBundle();
    const refreshed = createTokenBundle({
      access_token: 'access-token-2',
      refresh_token: 'refresh-token-2',
    });
    const updatedUser = { ...session.user, full_name: 'Tess Tested' };
    const me = createDeferred<Response>();
    const { storage, getValue } = createMockStorage(session);
    let feedCalls = 0;
    const client = createSessionClient({
      apiFetchImpl: jest.fn(async (path: string) => {
        if (path === '/auth/me') {
          return me.promise;
        }

        if (path === '/auth/refresh') {
          return createMockResponse(refreshed);
        }

        feedCalls += 1;
        return feedCalls === 1 ? expired() : createMockResponse({});
      }),
      storage,
    });

    await client.restoreSession();
    const check = client.refreshUser();
    await client.authenticatedApiFetch('/feed');
    me.resolve(createMockResponse({ user: updatedUser }));
    await check;

    expect(getValue()).toEqual({ ...refreshed, user: updatedUser });
  });

  test('a launch check that finishes after sign-out does not restore the session', async () => {
    const me = createDeferred<Response>();
    const { storage, getValue } = createMockStorage(createTokenBundle());
    const client = createSessionClient({
      apiFetchImpl: jest.fn(() => me.promise),
      storage,
    });

    await client.restoreSession();
    const check = client.refreshUser();
    await client.discardSession();
    me.resolve(createMockResponse({ user: createTokenBundle().user }));

    await expect(check).rejects.toBeInstanceOf(SessionRequiredError);
    expect(client.getCurrentUser()).toBeNull();
    expect(getValue()).toBeNull();
  });

  test.each([
    ['success', () => createMockResponse({ user: createTokenBundle().user })],
    ['expired token', expired],
    [
      'revoked token',
      () =>
        createMockResponse(
          { error: { code: 'TOKEN_REVOKED', message: 'Revoked.' } },
          401,
        ),
    ],
  ])(
    'an old %s response leaves a newer sign-in alone',
    async (_name, respond) => {
      const me = createDeferred<Response>();
      const next = createTokenBundle({
        access_token: 'next-access',
        refresh_token: 'next-refresh',
        user: { ...createTokenBundle().user, id: 'another-member' },
      });
      const { storage, getValue } = createMockStorage(createTokenBundle());
      const client = createSessionClient({
        apiFetchImpl: jest.fn(async (path: string) =>
          path === '/auth/me' ? me.promise : createMockResponse(next),
        ),
        storage,
      });

      await client.restoreSession();
      const check = client.refreshUser();
      await client.discardSession();
      await client.login('next@example.com', 'secret123');
      me.resolve(respond());

      await expect(check).rejects.toBeInstanceOf(SessionRequiredError);
      expect(getValue()).toEqual(next);
    },
  );

  test('a late expired-token reply reuses the token another request refreshed', async () => {
    const slow = createDeferred<Response>();
    const refreshed = createTokenBundle({
      access_token: 'access-token-2',
      refresh_token: 'refresh-token-2',
    });
    const { storage } = createMockStorage(createTokenBundle());
    const apiFetch = jest.fn(async (path: string, init?: RequestInit) => {
      if (path === '/auth/refresh') {
        return createMockResponse(refreshed);
      }

      const { Authorization } = init?.headers as Record<string, string>;

      if (Authorization === 'Bearer access-token-2') {
        return createMockResponse({});
      }

      return path === '/items' ? slow.promise : expired();
    });
    const client = createSessionClient({ apiFetchImpl: apiFetch, storage });

    await client.restoreSession();
    const items = client.authenticatedApiFetch('/items');
    await client.authenticatedApiFetch('/feed');
    slow.resolve(expired());

    expect((await items).status).toBe(200);
    expect(
      apiFetch.mock.calls.filter(([path]) => path === '/auth/refresh'),
    ).toHaveLength(1);
  });

  test('refreshes when the token another request refreshed has expired too', async () => {
    const slow = createDeferred<Response>();
    const bundle = (n: number) =>
      createTokenBundle({
        access_token: `access-token-${n}`,
        refresh_token: `refresh-token-${n}`,
      });
    const { storage, getValue } = createMockStorage(bundle(1));
    let refreshes = 0;
    const apiFetch = jest.fn(async (path: string, init?: RequestInit) => {
      if (path === '/auth/refresh') {
        refreshes += 1;
        return createMockResponse(bundle(refreshes + 1));
      }

      const { Authorization } = init?.headers as Record<string, string>;

      if (path === '/feed') {
        return Authorization === 'Bearer access-token-1'
          ? expired()
          : createMockResponse({});
      }

      if (Authorization === 'Bearer access-token-1') {
        return slow.promise;
      }

      return Authorization === 'Bearer access-token-2'
        ? expired()
        : createMockResponse({});
    });
    const client = createSessionClient({ apiFetchImpl: apiFetch, storage });

    await client.restoreSession();
    const items = client.authenticatedApiFetch('/items');
    await client.authenticatedApiFetch('/feed');
    slow.resolve(expired());

    expect((await items).status).toBe(200);
    expect(getValue()).toEqual(bundle(3));
  });

  test('a slow launch check does not undo a newer user refresh', async () => {
    const slow = createDeferred<Response>();
    const session = createTokenBundle();
    const edited = { ...session.user, full_name: 'Tess Tested' };
    const { storage, getValue } = createMockStorage(session);
    const client = createSessionClient({
      apiFetchImpl: jest
        .fn()
        .mockReturnValueOnce(slow.promise)
        .mockResolvedValueOnce(createMockResponse({ user: edited })),
      storage,
    });

    await client.restoreSession();
    const check = client.refreshUser();
    await client.refreshUser();
    slow.resolve(createMockResponse({ user: session.user }));

    await expect(check).resolves.toEqual(edited);
    expect(getValue()?.user).toEqual(edited);
  });

  test('reports the sign-out when a rejected session cannot be cleared from storage', async () => {
    const { storage } = createMockStorage(createTokenBundle());
    storage.clear = jest.fn().mockRejectedValue(new Error('Storage failed.'));
    const client = createSessionClient({
      apiFetchImpl: jest.fn(async () =>
        createMockResponse(
          { error: { code: 'TOKEN_REVOKED', message: 'Revoked.' } },
          401,
        ),
      ),
      storage,
    });
    const listener = jest.fn();

    await client.restoreSession();
    client.subscribe(listener);
    await expect(client.refreshUser()).rejects.toThrow();

    expect(listener).toHaveBeenLastCalledWith(null);
  });

  test('a slow save cannot overwrite a later sign-out', async () => {
    const slowSave = createDeferred<void>();
    const { storage, getValue } = createMockStorage();
    const save = storage.save;
    storage.save = async (session) => {
      await slowSave.promise;
      await save(session);
    };
    const client = createSessionClient({
      apiFetchImpl: jest.fn(async () =>
        createMockResponse(createTokenBundle()),
      ),
      storage,
    });

    const login = client.login('tester@example.com', 'secret123');
    await new Promise(process.nextTick);
    const discard = client.discardSession();
    slowSave.resolve();
    await Promise.all([login, discard]);

    expect(getValue()).toBeNull();
  });

  test('sign-out clears the session within its limit when the server never answers', async () => {
    jest.useFakeTimers();

    try {
      const { storage, getValue } = createMockStorage(createTokenBundle());
      const fetchImpl = jest.fn(
        (_url: string, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () =>
              reject(new Error('Aborted')),
            );
          }),
      );
      const client = createSessionClient({
        apiFetchImpl: createApiFetch(fetchImpl as unknown as typeof fetch),
        storage,
      });

      await client.restoreSession();
      const logout = client.logout();
      await jest.advanceTimersByTimeAsync(LOGOUT_TIMEOUT_MS);
      await logout;

      expect(getValue()).toBeNull();
      expect(client.getCurrentUser()).toBeNull();
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });
});
