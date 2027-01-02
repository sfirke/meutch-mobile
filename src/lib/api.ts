import { buildApiUrl } from '../config/env';

export type ApiRequestInit = RequestInit & { timeoutMs?: number };

export type ApiFetch = (
  path: string,
  init?: ApiRequestInit,
) => Promise<Response>;

type ApiErrorEnvelope = {
  error?: {
    code?: string;
    message?: string;
    details?: unknown;
  };
};

export class ApiError extends Error {
  code: string;
  status: number;
  /** Field-level messages from a 422 validation error, e.g. `{ field: [messages] }`. */
  details: Record<string, unknown> | null;

  constructor({
    code,
    message,
    status,
    details = null,
  }: {
    code: string;
    message: string;
    status: number;
    details?: Record<string, unknown> | null;
  }) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

// React Native's fetch never gives up on its own, so a dropped connection
// would otherwise leave the request pending forever.
export const DEFAULT_REQUEST_TIMEOUT_MS = 20_000;

// Large multipart bodies on mobile networks need longer.
export const UPLOAD_REQUEST_TIMEOUT_MS = 90_000;

export class RequestTimeoutError extends Error {
  constructor() {
    super('The request timed out.');
    this.name = 'RequestTimeoutError';
  }
}

export function createApiFetch(
  fetchImpl: typeof fetch = fetch,
  timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
): ApiFetch {
  return async (path, requestInit) => {
    const { timeoutMs: requestTimeoutMs, ...init } = requestInit ?? {};
    const controller = new AbortController();
    const callerSignal = init.signal;
    const abortFromCaller = () => controller.abort();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, requestTimeoutMs ?? timeoutMs);

    if (callerSignal?.aborted) {
      controller.abort();
    } else {
      callerSignal?.addEventListener('abort', abortFromCaller);
    }

    try {
      return await fetchImpl(buildApiUrl(path), {
        ...init,
        signal: controller.signal,
      });
    } catch (error) {
      if (timedOut) {
        throw new RequestTimeoutError();
      }

      throw error;
    } finally {
      clearTimeout(timer);
      callerSignal?.removeEventListener('abort', abortFromCaller);
    }
  };
}

export async function apiFetch(
  path: string,
  init?: ApiRequestInit,
): Promise<Response> {
  return createApiFetch()(path, init);
}

export function mergeHeaders(
  headers?: HeadersInit,
  extraHeaders?: Record<string, string>,
): Record<string, string> {
  const mergedHeaders: Record<string, string> = {};

  if (headers) {
    if (Array.isArray(headers)) {
      for (const [name, value] of headers) {
        mergedHeaders[name] = value;
      }
    } else if (typeof Headers !== 'undefined' && headers instanceof Headers) {
      headers.forEach((value, name) => {
        mergedHeaders[name] = value;
      });
    } else {
      Object.assign(mergedHeaders, headers);
    }
  }

  if (extraHeaders) {
    Object.assign(mergedHeaders, extraHeaders);
  }

  return mergedHeaders;
}

export function buildJsonRequestInit(
  body: unknown,
  init?: ApiRequestInit,
): ApiRequestInit {
  return {
    ...init,
    body: JSON.stringify(body),
    headers: mergeHeaders(init?.headers, {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    }),
  };
}

// No Content-Type: the runtime sets the multipart boundary itself.
export function buildMultipartRequestInit(
  formData: FormData,
  init?: ApiRequestInit,
): ApiRequestInit {
  return {
    ...init,
    body: formData,
    headers: mergeHeaders(init?.headers, { Accept: 'application/json' }),
  };
}

export function withBearerToken(
  token: string,
  init?: ApiRequestInit,
): ApiRequestInit {
  return {
    ...init,
    headers: mergeHeaders(init?.headers, {
      Authorization: `Bearer ${token}`,
    }),
  };
}

// The request timeout stops at the headers, and a connection lost partway
// through the body leaves the native read waiting forever, so it has its own.
function readJson(response: Response): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new RequestTimeoutError()),
      DEFAULT_REQUEST_TIMEOUT_MS,
    );

    response
      .json()
      .then(resolve, reject)
      .finally(() => clearTimeout(timer));
  });
}

export async function readJsonOrThrow<T>(response: Response): Promise<T> {
  if (!response.ok) {
    throw await readApiError(response);
  }

  return (await readJson(response)) as T;
}

export async function readApiError(response: Response): Promise<ApiError> {
  const clonedResponse =
    typeof response.clone === 'function' ? response.clone() : response;

  try {
    const payload = (await readJson(clonedResponse)) as ApiErrorEnvelope;
    const code = payload.error?.code || 'API_ERROR';
    const message =
      payload.error?.message ||
      `Request failed with status ${response.status}.`;
    const rawDetails = payload.error?.details;
    const details =
      rawDetails !== null &&
      typeof rawDetails === 'object' &&
      !Array.isArray(rawDetails)
        ? (rawDetails as Record<string, unknown>)
        : null;

    return new ApiError({ code, message, status: response.status, details });
  } catch {
    return new ApiError({
      code: 'API_ERROR',
      message: `Request failed with status ${response.status}.`,
      status: response.status,
    });
  }
}

/** A 2xx reply whose body the client could not parse; the write may have landed. */
export class UnreadableResponseError extends Error {
  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : 'Unreadable response.');
    this.name = 'UnreadableResponseError';
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

// Raised by the session layer before or instead of sending the request.
// Matched by name: session.ts imports this module, so importing the classes
// here would create a cycle.
const SESSION_ERROR_NAMES = new Set([
  'SessionExpiredError',
  'SessionRequiredError',
]);

// Maintenance replies, which the backend sends before handling the request.
const REFUSED_CODES = new Set(['API_READ_ONLY', 'API_DISABLED']);

/**
 * True when a failed write may still have reached the server: a timeout, a
 * dropped connection, a 2xx body the app could not parse, or a 5xx (which a
 * proxy can return after the backend committed). A 4xx means the server
 * refused it, and a session error means the write was never sent. Writes
 * without an idempotency token use this to tell the member to check before
 * trying again rather than resubmitting.
 */
export function isUnconfirmedWriteError(error: unknown): boolean {
  if (isApiError(error)) {
    return error.status >= 500 && !REFUSED_CODES.has(error.code);
  }

  return !(error instanceof Error && SESSION_ERROR_NAMES.has(error.name));
}
