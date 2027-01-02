import {
  ApiError,
  apiFetch,
  buildJsonRequestInit,
  isApiError,
  readApiError,
  readJsonOrThrow,
  withBearerToken,
  type ApiFetch,
  type ApiRequestInit,
} from './api';
import { secureSessionStorage, type SessionStorage } from './sessionStorage';

export type AuthenticatedUser = {
  id: string;
  email: string;
  email_confirmed: boolean;
  first_name: string;
  last_name: string;
  full_name: string;
  profile_image_url: string | null;
};

export type TokenBundle = {
  access_token: string;
  refresh_token: string;
  token_type: 'Bearer';
  access_token_expires_at: string;
  refresh_token_expires_at: string;
  user: AuthenticatedUser;
};

type CurrentUserResponse = {
  user: AuthenticatedUser;
};

/** Signing out waits this long in total for the server to revoke the tokens. */
export const LOGOUT_TIMEOUT_MS = 5_000;

type SessionListener = (user: AuthenticatedUser | null) => void;

const ACCESS_EXPIRED_CODE = 'TOKEN_EXPIRED';
const AUTH_REQUIRED_CODE = 'AUTHENTICATION_REQUIRED';
const INVALID_TOKEN_CODE = 'INVALID_TOKEN';
const REVOKED_TOKEN_CODE = 'TOKEN_REVOKED';
const SESSION_EXPIRED_MESSAGE =
  'Your session has expired. Please sign in again.';

export class SessionRequiredError extends Error {
  constructor() {
    super('You must sign in before making authenticated requests.');
    this.name = 'SessionRequiredError';
  }
}

export class SessionExpiredError extends Error {
  constructor(message = SESSION_EXPIRED_MESSAGE) {
    super(message);
    this.name = 'SessionExpiredError';
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function parseAuthenticatedUser(value: unknown): AuthenticatedUser {
  if (!isObject(value)) {
    throw new Error('Invalid authenticated user payload.');
  }

  const {
    email,
    email_confirmed: emailConfirmed,
    first_name: firstName,
    full_name: fullName,
    id,
    last_name: lastName,
    profile_image_url: profileImageUrl,
  } = value;

  if (
    !isString(id) ||
    !isString(email) ||
    typeof emailConfirmed !== 'boolean' ||
    !isString(firstName) ||
    !isString(lastName) ||
    !isString(fullName) ||
    !(profileImageUrl === null || typeof profileImageUrl === 'string')
  ) {
    throw new Error('Invalid authenticated user payload.');
  }

  return {
    id,
    email,
    email_confirmed: emailConfirmed,
    first_name: firstName,
    last_name: lastName,
    full_name: fullName,
    profile_image_url: profileImageUrl,
  };
}

function parseTokenBundle(value: unknown): TokenBundle {
  if (!isObject(value)) {
    throw new Error('Invalid token bundle payload.');
  }

  const {
    access_token: accessToken,
    access_token_expires_at: accessTokenExpiresAt,
    refresh_token: refreshToken,
    refresh_token_expires_at: refreshTokenExpiresAt,
    token_type: tokenType,
    user,
  } = value;

  if (
    !isString(accessToken) ||
    !isString(refreshToken) ||
    !isString(accessTokenExpiresAt) ||
    !isString(refreshTokenExpiresAt) ||
    tokenType !== 'Bearer'
  ) {
    throw new Error('Invalid token bundle payload.');
  }

  return {
    access_token: accessToken,
    refresh_token: refreshToken,
    token_type: 'Bearer',
    access_token_expires_at: accessTokenExpiresAt,
    refresh_token_expires_at: refreshTokenExpiresAt,
    user: parseAuthenticatedUser(user),
  };
}

function isSessionInvalidCode(code: string): boolean {
  return (
    code === AUTH_REQUIRED_CODE ||
    code === INVALID_TOKEN_CODE ||
    code === REVOKED_TOKEN_CODE
  );
}

function isTerminalRefreshError(error: unknown): error is ApiError {
  return (
    isApiError(error) &&
    (error.code === ACCESS_EXPIRED_CODE || isSessionInvalidCode(error.code))
  );
}

async function requestTokenBundle(
  request: ApiFetch,
  path: string,
  init: ApiRequestInit,
): Promise<TokenBundle> {
  const response = await request(path, init);
  const payload = await readJsonOrThrow<unknown>(response);

  return parseTokenBundle(payload);
}

export function createSessionClient(options?: {
  apiFetchImpl?: ApiFetch;
  storage?: SessionStorage;
}) {
  const request = options?.apiFetchImpl ?? apiFetch;
  const storage = options?.storage ?? secureSessionStorage;
  const listeners = new Set<SessionListener>();
  let currentSession: TokenBundle | null = null;
  // Changes on every sign-in and sign-out but not on a token refresh, so a slow
  // response can tell whether the sign-in it belongs to is still current.
  let signInId = 0;
  let storageQueue: Promise<void> = Promise.resolve();
  let userRequestCount = 0;
  let appliedUserRequest = 0;

  function notify() {
    const currentUser = currentSession?.user ?? null;

    for (const listener of listeners) {
      listener(currentUser);
    }
  }

  // In order, so a slow save cannot put back tokens that were since replaced.
  function persist(session: TokenBundle | null): Promise<void> {
    const write = storageQueue.then(() =>
      session ? storage.save(session) : storage.clear(),
    );

    storageQueue = write.catch(() => {});

    return write;
  }

  async function updateSession(session: TokenBundle) {
    currentSession = session;
    await persist(session);
    notify();
  }

  async function startSession(session: TokenBundle) {
    signInId += 1;
    await updateSession(session);
  }

  async function endSession() {
    signInId += 1;
    currentSession = null;

    try {
      await persist(null);
    } finally {
      // The session is over even if the phone could not clear its copy.
      notify();
    }
  }

  let pendingRefresh: Promise<TokenBundle> | null = null;

  // Refresh tokens rotate and the backend revokes the whole family when a
  // rotated token is replayed, so concurrent callers must share one refresh.
  function refreshCurrentSession(): Promise<TokenBundle> {
    if (!pendingRefresh) {
      pendingRefresh = performRefresh().finally(() => {
        pendingRefresh = null;
      });
    }

    return pendingRefresh;
  }

  async function performRefresh(): Promise<TokenBundle> {
    const sessionToRefresh = currentSession;
    const refreshSignInId = signInId;

    if (!sessionToRefresh) {
      throw new SessionRequiredError();
    }

    try {
      const refreshedSession = await requestTokenBundle(
        request,
        '/auth/refresh',
        withBearerToken(sessionToRefresh.refresh_token, {
          method: 'POST',
        }),
      );

      if (signInId !== refreshSignInId) {
        // The session was cleared or replaced (logout/login) mid-refresh.
        throw new SessionRequiredError();
      }

      await updateSession(refreshedSession);

      return refreshedSession;
    } catch (error) {
      if (isTerminalRefreshError(error)) {
        if (signInId !== refreshSignInId) {
          throw new SessionRequiredError();
        }

        await endSession();
        throw new SessionExpiredError();
      }

      throw error;
    }
  }

  async function logoutWithToken(
    token: string,
    timeoutMs: number,
  ): Promise<boolean> {
    try {
      const response = await request(
        '/auth/logout',
        withBearerToken(token, {
          method: 'POST',
          timeoutMs,
        }),
      );

      return response.ok;
    } catch {
      return false;
    }
  }

  async function authenticatedApiFetch(path: string, init?: ApiRequestInit) {
    if (!currentSession) {
      throw new SessionRequiredError();
    }

    const requestSignInId = signInId;

    // A rejected token ends only the sign-in it belongs to.
    const expireSession = async (): Promise<never> => {
      if (signInId !== requestSignInId) {
        throw new SessionRequiredError();
      }

      await endSession();
      throw new SessionExpiredError();
    };

    const sendAuthenticatedRequest = (accessToken: string) =>
      request(path, withBearerToken(accessToken, init));

    let token = currentSession.access_token;
    let hasRefreshed = false;
    let response = await sendAuthenticatedRequest(token);

    while (response.status === 401) {
      const error = await readApiError(response);

      if (isSessionInvalidCode(error.code)) {
        return expireSession();
      }

      if (error.code !== ACCESS_EXPIRED_CODE) {
        return response;
      }

      if (!currentSession || signInId !== requestSignInId) {
        throw new SessionRequiredError();
      }

      if (currentSession.access_token !== token) {
        // Another request refreshed while this one was in flight. That token
        // can have expired too, if the app was suspended meanwhile.
        token = currentSession.access_token;
      } else if (hasRefreshed) {
        return expireSession();
      } else {
        hasRefreshed = true;
        token = (await refreshCurrentSession()).access_token;
      }

      response = await sendAuthenticatedRequest(token);
    }

    return response;
  }

  return {
    subscribe(listener: SessionListener) {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },

    getCurrentUser() {
      return currentSession?.user ?? null;
    },

    async login(email: string, password: string) {
      const session = await requestTokenBundle(
        request,
        '/auth/login',
        buildJsonRequestInit(
          {
            email: email.trim(),
            password,
          },
          {
            method: 'POST',
          },
        ),
      );

      await startSession(session);

      return session.user;
    },

    // Reads storage only, so opening the app never waits for the network.
    // Follow with refreshUser() to check the session with the server.
    async restoreSession() {
      currentSession = await storage.load();
      signInId += 1;
      notify();

      return currentSession?.user ?? null;
    },

    async logout() {
      const session = currentSession;

      if (session) {
        const deadline = Date.now() + LOGOUT_TIMEOUT_MS;
        const loggedOutWithAccessToken = await logoutWithToken(
          session.access_token,
          LOGOUT_TIMEOUT_MS,
        );
        const remainingMs = deadline - Date.now();

        if (!loggedOutWithAccessToken && remainingMs > 0) {
          await logoutWithToken(session.refresh_token, remainingMs);
        }
      }

      await endSession();
    },

    // Drops the session locally without calling the API, e.g. after the
    // account was deleted and its tokens are already invalid.
    async discardSession() {
      await endSession();
    },

    async refreshUser() {
      if (!currentSession) {
        throw new SessionRequiredError();
      }

      const userSignInId = signInId;
      userRequestCount += 1;
      const userRequest = userRequestCount;
      const response = await authenticatedApiFetch('/auth/me');
      const payload = await readJsonOrThrow<CurrentUserResponse>(response);
      const user = parseAuthenticatedUser(payload.user);

      // The member may have signed out, or someone else in, meanwhile.
      if (!currentSession || signInId !== userSignInId) {
        throw new SessionRequiredError();
      }

      // A slow launch check must not undo a newer reply, such as the one
      // fetched after a profile edit.
      if (userRequest < appliedUserRequest) {
        return currentSession.user;
      }

      appliedUserRequest = userRequest;
      await updateSession({
        ...currentSession,
        user,
      });

      return user;
    },

    authenticatedApiFetch,
  };
}

export const sessionClient = createSessionClient();
